"""Feedback names every slip in a reply, each with its own category and its own one-change correction,
plus the whole reply corrected, shown straight away (each line is answered once)."""

from __future__ import annotations

from fastapi.testclient import TestClient

from ai_tutor.services.evaluator import (
    MAX_ERRORS,
    Answer,
    GrammarError,
    LineContext,
    Signals,
    focus,
    tidy,
)

from .conftest import CSRF

TWO_SLIPS = "Don't worry, she settle quickly. She have her favourite toy."
CTX = LineContext(scene="s", character_name="Ria's mother", possessive="her", parent_line="Will she be okay?")


def err(original: str, correction: str, sentence: str, kind: str = "other") -> GrammarError:
    return GrammarError(
        original=original,
        correction=correction,
        type=kind,
        explanation="A rule.",
        fixed_sentence=sentence,  # type: ignore[arg-type]
    )


def answer(errors: list[GrammarError], corrected: str | None = None) -> Answer:
    return Answer(
        status="on_topic",
        has_mistakes=bool(errors),
        follow_up="Okay, ma'am.",
        errors=errors,
        corrected=corrected,
        positives=["Kind"],
        signals=Signals(),
    )


def test_tidy_keeps_real_distinct_slips_with_clean_categories() -> None:
    said = "She settle quickly. She have a toy. I will call in morning. We discuss about it. It is more better."
    result = tidy(
        answer(
            [
                err("settle", "will settle", "She will settle quickly.", "tense"),
                err("Settle", "will settle", "She will settle quickly!", "tense"),  # the same slip again
                err("have", "has", "She has a toy.", "agreement"),
                err("go", "goes", "She goes."),  # never said: dropped, never invented
                err("in morning", "in the morning", "I will call in the morning.", "article"),
                err("discuss about", "discuss", "We discuss it.", "preposition"),
                err("more better", "better", "It is better."),
                err("It is", "It's", "It's more better."),  # a seventh
            ],
            corrected="She will settle quickly. She has a toy.",
        ),
        said,
        CTX,
    )
    assert result.category == "tense" and result.fix and result.fix.better == "She will settle quickly."
    assert [(m.wrong, m.category) for m in result.more_fixes] == [
        ("have", "agreement"),
        ("in morning", "article"),
        ("discuss about", "preposition"),
        ("more better", "grammar"),
        ("It is", "grammar"),
    ]
    assert 1 + len(result.more_fixes) == MAX_ERRORS
    assert result.corrected == "She will settle quickly. She has a toy."
    assert result.answer == "She will settle quickly. She has a toy."
    # One slip: no "All together" line (it would repeat the fix), but the answer is her whole reply fixed.
    one = tidy(answer([err("settle", "will settle", "She will settle.")], "She will settle."), "She settle.", CTX)
    assert one.more_fixes == [] and one.corrected is None and one.answer == "She will settle."


def test_each_fix_is_cut_to_the_sentence_that_changed() -> None:
    said = "Yes sir, you can meet to her tomorrow. She are free at ten o'clock."
    assert focus("Yes sir, you can meet her tomorrow. She are free at ten o'clock.", said) == (
        "Yes sir, you can meet her tomorrow."
    )
    assert focus("Yes sir, you can meet to her tomorrow. She is free at ten o'clock.", said) == (
        "She is free at ten o'clock."
    )
    assert focus("She is free.", said) == "She is free."  # already one sentence
    result = tidy(
        answer(
            [
                err("meet to her", "meet her", "Yes sir, you can meet her tomorrow. She are free at ten o'clock."),
                err("She are", "She is", "Yes sir, you can meet to her tomorrow. She is free at ten o'clock."),
            ],
            corrected="Yes sir, you can meet her tomorrow. She is free at ten o'clock.",
        ),
        said,
        CTX,
    )
    assert result.fix and result.fix.better == "Yes sir, you can meet her tomorrow."
    assert result.more_fixes[0].better == "She is free at ten o'clock."
    assert result.corrected == "Yes sir, you can meet her tomorrow. She is free at ten o'clock."  # the whole reply


def reply(learner: TestClient, turn_id: str, text: str) -> dict[str, object]:
    r = learner.post(
        "/api/tutor/moments/morning-greeting/replies", json={"turnId": turn_id, "transcript": text}, headers=CSRF
    )
    assert r.status_code == 200, r.text
    body: dict[str, object] = r.json()
    return body


def test_reply_and_summary_carry_every_slip(learner: TestClient) -> None:
    run = learner.post("/api/tutor/moments/morning-greeting/run", json={}, headers=CSRF).json()
    first = run["turnIds"][0]
    result = reply(learner, first, TWO_SLIPS)
    assert result["outcome"] == "corrected" and result["mistakesCount"] == 2
    feedback = result["feedback"]
    assert feedback["category"] == "tense" and feedback["fix"]["better"] == "Don’t worry, she will settle quickly."  # type: ignore[index]
    assert feedback["moreFixes"] == [  # type: ignore[index]
        {
            "wrong": "have",
            "better": "She has her favourite toy.",
            "tip": "With he, she or it, add -s: “She likes”, “He has”.",
            "category": "agreement",
        }
    ]
    corrected = "Don’t worry, she will settle quickly. She has her favourite toy."
    assert feedback["corrected"] == corrected and result["answer"] == corrected  # type: ignore[index]
    assert result["reprompt"] is None

    # Finish the run: the summary keeps both slips for that line.
    run = result["run"]
    while not run["completed"]:  # type: ignore[index]
        i = run["turnIndex"]  # type: ignore[index]
        run = reply(learner, run["turnIds"][i], "Thank you, ma'am, I will check.")["run"]  # type: ignore[index]
    item = learner.get("/api/tutor/moments/morning-greeting/summary").json()["practise"][0]
    assert item["category"] == "tense" and [m["category"] for m in item["moreFixes"]] == ["agreement"]
    assert item["corrected"] == corrected


def test_story_names_several_slips(learner: TestClient) -> None:
    story = learner.post(
        "/api/tutor/stories",
        data={"transcript": "A mother asked me in morning about lunch and I said he eat well."},
        headers=CSRF,
    ).json()
    assert story["category"] == "agreement" and [m["category"] for m in story["moreFixes"]] == ["article"]
    assert story["moreFixes"][0]["better"].startswith("A mother asked me in the morning")
    saved = learner.get("/api/tutor/stories").json()[0]
    assert saved["moreFixes"] == story["moreFixes"]
