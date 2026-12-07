"""Small PCM helpers shared by the voice and listening services (no third-party audio libs)."""

from __future__ import annotations

import io
import wave
from array import array

LISTEN_RATE = 16_000  # browser → us → Saaras: PCM16 mono 16 kHz (AudioWorklet downsampling)
VOICE_RATE = 24_000  # Bulbul → us → browser: PCM16 mono 24 kHz


def pcm_to_wav(pcm: bytes, rate: int) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(pcm)
    return buf.getvalue()


def wav_to_pcm(data: bytes) -> tuple[bytes, int]:
    with wave.open(io.BytesIO(data), "rb") as w:
        return w.readframes(w.getnframes()), w.getframerate()


def trim_silence(pcm: bytes, rate: int, threshold: int = 300, pad_ms: int = 80) -> bytes:
    """Drop near-silent samples at both ends (keeps a little padding so words aren't clipped)."""
    if len(pcm) < 4:
        return pcm
    samples = array("h")
    samples.frombytes(pcm[: len(pcm) - len(pcm) % 2])
    start = next((i for i, s in enumerate(samples) if abs(s) > threshold), None)
    if start is None:
        return pcm
    end = len(samples) - next(i for i, s in enumerate(reversed(samples)) if abs(s) > threshold)
    pad = rate * pad_ms // 1000
    return samples[max(0, start - pad) : min(len(samples), end + pad)].tobytes()


def duration_ms(pcm: bytes, rate: int) -> int:
    return len(pcm) * 1000 // (2 * rate)


def resample(pcm: bytes, src_rate: int, dst_rate: int) -> bytes:
    """Linear-interpolation resampler for PCM16 mono (a voice at another rate, and the self-check)."""
    src = array("h")
    src.frombytes(pcm[: len(pcm) - len(pcm) % 2])
    if not src or src_rate == dst_rate:
        return src.tobytes()
    n = int(len(src) * dst_rate / src_rate)
    out = array("h", bytes(2 * n))
    step = src_rate / dst_rate
    last = len(src) - 1
    for i in range(n):
        pos = i * step
        j = int(pos)
        frac = pos - j
        a = src[j]
        b = src[min(j + 1, last)]
        out[i] = int(a + (b - a) * frac)
    return out.tobytes()


# ---- quiet microphones ----------------------------------------------------------------------------
# Many Windows laptops record very softly (input level low, a far-field array mic, the wrong input): the
# browser gets real sound, but so faint that Saaras hears no words. Quiet audio is raised before it goes
# to Saaras; a normal microphone (speech peaks well above QUIET_PEAK) is never touched.
QUIET_PEAK = 3_277  # about -20 dBFS
TARGET_PEAK = 16_384  # about -6 dBFS
MAX_GAIN = 16.0  # at most +24 dB, so room noise is never blown up into "speech"


def _samples(pcm: bytes) -> array[int]:
    samples = array("h")
    samples.frombytes(pcm[: len(pcm) - len(pcm) % 2])
    return samples


def peak(pcm: bytes) -> int:
    """The loudest sample (0–32768)."""
    samples = _samples(pcm)
    return max(max(samples), -min(samples)) if samples else 0


def peak_db(pcm: bytes) -> float:
    """The loudest sample in dBFS (0 = full scale; -96 for silence), for the hearing log."""
    import math

    loudest = peak(pcm)
    return round(20 * math.log10(loudest / 32768), 1) if loudest else -96.0


def gain_for(loudest: int) -> float:
    if loudest <= 0 or loudest >= QUIET_PEAK:
        return 1.0
    return min(MAX_GAIN, TARGET_PEAK / loudest)


def amplify(pcm: bytes, gain: float) -> bytes:
    if gain == 1.0:
        return pcm
    return array("h", (max(-32768, min(32767, int(x * gain))) for x in _samples(pcm))).tobytes()


def boost(pcm: bytes) -> bytes:
    """A whole recording raised to a normal level if it is quiet (unchanged otherwise)."""
    return amplify(pcm, gain_for(peak(pcm)))


class Booster:
    """The same for a live stream: the gain follows the loudest sample so far, so it only ever goes down
    (no pumping) and her voice is never clipped by more than one 250 ms piece."""

    def __init__(self) -> None:
        self.loudest = 0

    def __call__(self, pcm: bytes) -> bytes:
        self.loudest = max(self.loudest, peak(pcm))
        return amplify(pcm, gain_for(self.loudest))
