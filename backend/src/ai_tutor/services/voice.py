"""Spoken lines in Sarvam Bulbul v4 Flash (Indian English voices), English only.

Bulbul is billed per character, so the cost is kept down in four ways:

* Sentence cache: every line is split into sentences, and each sentence is recorded once per voice and
  kept on disk as WAV. A line is played by joining its sentences, so "That's a relief! Ma'am, she ate
  well." costs nothing when both sentences were heard before, in any line, by any teacher.
* Fixed wording: the coach's praise, the parent's reactions and goodbye (evaluator.py) and every published
  line are recorded in the background at startup, so most lines are already paid for.
* Only text the app itself shows the learner can be voiced (``VoiceService.allowed``), so the endpoint
  can't be used as a general text-to-speech service.
* A daily cap on NEW characters sent to Bulbul (VOICE_NEW_CHARS_PER_DAY); past it the browser's own
  voice is used until the next day.

Every line is checked to be English only before it is sent: Bulbul is always asked for en-IN.
"""

from __future__ import annotations

import asyncio
import base64
import contextlib
import hashlib
import os
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Protocol

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..logs import log
from ..models import Learner, Moment, Reply, Run, shown_reply
from .audio import VOICE_RATE, pcm_to_wav, resample, trim_silence, wav_to_pcm
from .content import published_moments
from .evaluator import (
    ASK_MORE_LINE,
    GOODBYE_LINE,
    PARENT_REACTIONS,
    PRAISE_LINES,
    SAFE_PARENT_LINE,
    english_only,
    split_sentences,
)

CACHE_VERSION = "1"  # bump to re-record everything
LANGUAGE = "en-IN"  # the voice speaks English only, always
SENTENCE_GAP_MS = 140  # pause between joined sentences
MAX_LINE_CHARS = 400

# A parent who is a man speaks with the male voice: fathers, uncles, grandfathers, "Mr. Mehta".
_MALE_WORDS = {
    *("father", "dad", "daddy", "papa", "uncle", "brother", "mr", "sir"),
    *("grandfather", "grandpa", "nana", "dada"),  # nana / dada: grandfathers in Indian English
}


def is_male_character(name: str, role: str = "") -> bool:
    """From the character's name or role ("Kabir’s father", "Mr. Mehta"); everyone else keeps the default voice."""
    words = {w.strip(".,;:()").lower() for w in f"{name} {role}".replace("’", " ").replace("'", " ").split()}
    return bool(words & _MALE_WORDS)


class VoiceUnavailable(RuntimeError):
    """No audio could be produced; the browser falls back to its own voice."""


@dataclass(frozen=True)
class VoiceProfile:
    voice: str  # a Bulbul speaker id, e.g. "ritu_en_edtech"


class Synthesizer(Protocol):
    name: str

    async def synthesize(self, text: str, profile: VoiceProfile) -> bytes:
        """Return PCM16 mono 24 kHz audio of ``text`` (one sentence) read aloud."""
        ...


class BulbulSynthesizer:
    name = "bulbul"

    def __init__(
        self, api_key: str, model: str = "bulbul:v4-flash", *, pace: float = 1.0, timeout: float = 20.0
    ) -> None:
        self._key = api_key
        self.model = model
        self.pace = pace
        self.timeout = timeout
        self._client: Any = None

    def _sarvam(self) -> Any:
        if self._client is None:
            from sarvamai import AsyncSarvamAI

            self._client = AsyncSarvamAI(api_subscription_key=self._key, timeout=self.timeout)
        return self._client

    async def synthesize(self, text: str, profile: VoiceProfile) -> bytes:
        if not english_only(text):
            raise VoiceUnavailable("not English")
        last: Exception | None = None
        for _ in range(2):  # one retry for a dropped connection
            try:
                result = await asyncio.wait_for(
                    self._sarvam().text_to_speech.convert(
                        text=text,
                        language_code=LANGUAGE,
                        speaker=profile.voice,
                        model=self.model,
                        pace=self.pace,
                        speech_sample_rate=VOICE_RATE,
                        output_audio_codec="wav",
                    ),
                    self.timeout,
                )
                pcm = b""
                for item in getattr(result, "audios", None) or []:
                    data, rate = wav_to_pcm(base64.b64decode(item))
                    pcm += data if rate == VOICE_RATE else resample(data, rate, VOICE_RATE)
                if not pcm:
                    raise VoiceUnavailable("empty audio")
                return trim_silence(pcm, VOICE_RATE)
            except VoiceUnavailable:
                raise
            except Exception as exc:  # noqa: BLE001 - network, quota, auth: the browser voice takes over
                last = exc
                log.warning("bulbul_failed", error=type(exc).__name__)
                if "401" in str(exc) or "403" in str(exc):
                    break
        raise VoiceUnavailable(f"bulbul unavailable ({type(last).__name__})")


class VoiceService:
    """Sentence cache on disk + de-duplicated synthesis + the allow-list of speakable text."""

    def __init__(
        self,
        synth: Synthesizer | None,
        cache_dir: Path,
        *,
        parent_voice: str,
        coach_voice: str,
        model_tag: str,
        parent_voice_male: str | None = None,
        concurrency: int = 2,
        new_chars_per_day: int = 0,
    ) -> None:
        self.synth = synth
        self.cache_dir = cache_dir
        self.parent_voice = parent_voice
        self.parent_voice_male = parent_voice_male or parent_voice
        self.coach_voice = coach_voice
        self.model_tag = model_tag
        self.new_chars_per_day = new_chars_per_day
        self._locks: dict[str, asyncio.Lock] = {}
        self._sem = asyncio.Semaphore(concurrency)
        self._billed_day = ""
        self.billed_chars = 0  # new characters sent to Bulbul today

    @property
    def enabled(self) -> bool:
        return self.synth is not None

    def parent(self, m: Moment) -> VoiceProfile:
        if m.kind == "baseline":  # the first chat is ELSA herself
            return self.coach()
        male = is_male_character(m.character_name, m.character_role or "")
        return VoiceProfile(self.parent_voice_male if male else self.parent_voice)

    def coach(self) -> VoiceProfile:
        return VoiceProfile(self.coach_voice)

    def _path(self, sentence: str, profile: VoiceProfile) -> Path:
        key = "|".join((CACHE_VERSION, self.model_tag, LANGUAGE, profile.voice, sentence))
        return self.cache_dir / f"{hashlib.sha256(key.encode()).hexdigest()}.wav"

    def cached(self, text: str, profile: VoiceProfile) -> bool:
        return all(self._path(s, profile).is_file() for s in split_sentences(text))

    def _charge(self, chars: int) -> None:
        today = datetime.now(timezone.utc).date().isoformat()
        if today != self._billed_day:
            self._billed_day, self.billed_chars = today, 0
        if self.new_chars_per_day and self.billed_chars + chars > self.new_chars_per_day:
            log.warning("voice_daily_cap_reached", cap=self.new_chars_per_day)
            raise VoiceUnavailable("daily voice budget used")
        self.billed_chars += chars

    async def _sentence(self, sentence: str, profile: VoiceProfile) -> bytes:
        """PCM of one sentence: from the cache, or recorded once (and only once, even when asked twice)."""
        path = self._path(sentence, profile)
        if path.is_file():
            return (await asyncio.to_thread(wav_to_pcm, await asyncio.to_thread(path.read_bytes)))[0]
        if self.synth is None:
            raise VoiceUnavailable("voice disabled")
        lock = self._locks.setdefault(path.name, asyncio.Lock())
        try:
            async with lock:
                if path.is_file():  # made while we waited
                    return (await asyncio.to_thread(wav_to_pcm, await asyncio.to_thread(path.read_bytes)))[0]
                self._charge(len(sentence))
                async with self._sem:
                    pcm = await self.synth.synthesize(sentence, profile)
                await asyncio.to_thread(self._write, path, pcm_to_wav(pcm, VOICE_RATE))
                return pcm
        finally:
            if not lock.locked():
                self._locks.pop(path.name, None)

    async def wav(self, text: str, profile: VoiceProfile) -> bytes:
        text = " ".join(text.split())
        if not text or len(text) > MAX_LINE_CHARS or not english_only(text):
            raise VoiceUnavailable("not a speakable line")
        gap = b"\0\0" * (VOICE_RATE * SENTENCE_GAP_MS // 1000)
        pieces = [await self._sentence(s, profile) for s in split_sentences(text)]
        return pcm_to_wav(gap.join(pieces), VOICE_RATE)

    @staticmethod
    def _write(path: Path, data: bytes) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(f".{os.getpid()}.tmp")
        tmp.write_bytes(data)
        os.replace(tmp, path)  # atomic: readers never see half a file

    # ---- what may be spoken -----------------------------------------------------------------

    async def allowed(self, db: AsyncSession, learner: Learner, text: str) -> VoiceProfile | None:
        """The profile to speak ``text`` with, or None if the app never shows this learner that text."""
        from .learner import allowed_source  # local import: learner imports journey → voice-free

        if not english_only(text):
            return None
        moments = await published_moments(db)
        for m in moments:
            for t in m.turns:
                if t.parent_line == text:
                    return self.parent(m)
        if text in PRAISE_LINES:
            return self.coach()
        # The parent's adaptive lines and the coach's praise from her own replies.
        rows = await db.execute(
            select(Run.moment_id, Reply.follow_up, Reply.spoken)
            .join(Run, Reply.run_id == Run.id)
            .where(
                Run.learner_id == learner.id,
                shown_reply(),
                (Reply.follow_up == text) | (Reply.spoken == text),
            )
            .limit(1)
        )
        row = rows.first()
        if row is not None:
            moment_id, follow_up, _ = row
            owner = next((x for x in moments if x.id == moment_id), None)
            return self.parent(owner) if follow_up == text and owner is not None else self.coach()
        return self.coach() if await allowed_source(db, learner, text) else None

    def fixed_lines(self) -> list[tuple[str, VoiceProfile]]:
        """The fixed wording every teacher hears (praise, the parents' reactions and goodbye)."""
        jobs = [(line, self.coach()) for line in PRAISE_LINES]
        for voice in dict.fromkeys((self.parent_voice, self.parent_voice_male)):
            for line in (*PARENT_REACTIONS, GOODBYE_LINE, ASK_MORE_LINE, SAFE_PARENT_LINE):
                jobs.append((line, VoiceProfile(voice)))
        return jobs

    async def prewarm(self, sessionmaker: Any) -> None:
        """Record every published sentence that isn't cached yet (startup background task)."""
        if self.synth is None:
            return
        async with sessionmaker() as db:
            moments = await published_moments(db)
        jobs: list[tuple[str, VoiceProfile]] = self.fixed_lines()
        for m in moments:
            for t in m.turns:
                jobs.append((t.parent_line, self.parent(m)))
                if t.hint_kind == "sentence" and t.hint_text:
                    jobs.append((t.hint_text, self.coach()))
            for phrase in (m.lesson or {}).get("phrases", []):
                if phrase.get("text"):
                    jobs.append((str(phrase["text"]), self.coach()))
        sentences = list(dict.fromkeys((s, p) for text, p in jobs if english_only(text) for s in split_sentences(text)))
        todo = [(s, p) for s, p in sentences if not self._path(s, p).is_file()]
        made = failures = 0
        for sentence, profile in todo:
            try:
                await self._sentence(sentence, profile)
                made += 1
                failures = 0
            except VoiceUnavailable:
                failures += 1
                if failures >= 3:
                    log.warning("voice_prewarm_stopped", made=made, remaining=len(todo) - made)
                    return
        log.info("voice_prewarm_done", made=made, cached=len(sentences) - len(todo), billed_chars=self.billed_chars)


async def cancel(task: asyncio.Task[None] | None) -> None:
    if task and not task.done():
        task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await task
