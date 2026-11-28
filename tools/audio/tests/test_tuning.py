import json
from pathlib import Path

import pytest

from murmeli_audio.config import Paths
from murmeli_audio.jobs import Candidate, build_jobs, job_key
from murmeli_audio.tuning import Tuning, load_tuning, unmatched

VOICES = {"de-CH": "vd", "en-US": "ve"}


def write_voice(paths: Paths, locale: str, voice_id: str) -> None:
    folder = paths.voices / locale / voice_id
    folder.mkdir(parents=True)
    (folder / "meta.json").write_text(json.dumps({"ref_text": "x"}), encoding="utf-8")


def write_tuning(paths: Paths, body: str) -> Path:
    file = paths.root / "tuning.yaml"
    file.write_text(body, encoding="utf-8")
    return file


def test_missing_file_is_empty(paths: Paths) -> None:
    assert load_tuning(paths) == {}


def test_loads_speak_and_voice(paths: Paths) -> None:
    write_voice(paths, "de-CH", "alt")
    write_tuning(paths, 'de-CH:\n  "Kuh": {speak: "Kuh."}\n  "Ohr": {voice: alt}\n')
    assert load_tuning(paths) == {
        ("de-CH", "Kuh"): Tuning(speak="Kuh."),
        ("de-CH", "Ohr"): Tuning(voice="alt"),
    }


@pytest.mark.parametrize(
    ("body", "message"),
    [
        ('fr-FR:\n  "x": {speak: "y"}\n', "locale"),
        ('de-CH:\n  "x": {}\n', "speak or voice"),
        ('de-CH:\n  "x": {sped: "y"}\n', "sped"),
        ('de-CH:\n  "x": {voice: missing}\n', "missing"),
        ('de-CH:\n  "x": {speak: ""}\n', "speak"),
        ('de-CH:\n  "x": "y"\n', "mapping"),
        ('de-CH:\n  7: {speak: "sieben."}\n', "quote"),
        ('de-CH:\n  no: {speak: "nein."}\n', "quote"),
        ("- de-CH\n", "mapping"),
        ("de-CH: [x]\n", "mapping"),
    ],
)
def test_rejects_invalid_entries(paths: Paths, body: str, message: str) -> None:
    write_tuning(paths, body)
    with pytest.raises(ValueError, match=message):
        load_tuning(paths)


def test_build_jobs_applies_tuning() -> None:
    cands = [
        Candidate("de-CH", "Kuh", "slot:word"),
        Candidate("de-CH", "Qu wie Qualle", "lexicon:digraphs.Qu", speak="Kuh-Uh wie Qualle"),
        Candidate("de-CH", "Hut", "slot:word"),
    ]
    tuning = {
        ("de-CH", "Kuh"): Tuning(speak="Kuh.", voice="alt"),
        ("de-CH", "Qu wie Qualle"): Tuning(speak="Qu wie Qualle."),
    }
    jobs = {j.text: j for j in build_jobs(cands, VOICES, "fake", "fake-1", tuning)}
    assert (jobs["Kuh"].spoken, jobs["Kuh"].voice) == ("Kuh.", "alt")
    assert jobs["Kuh"].key == job_key("de-CH", "Kuh", "alt", "fake", "fake-1", speak="Kuh.")
    assert jobs["Qu wie Qualle"].spoken == "Qu wie Qualle."
    assert jobs["Qu wie Qualle"].voice == "vd"
    assert jobs["Hut"].key == job_key("de-CH", "Hut", "vd", "fake", "fake-1")


def test_tuning_merges_candidates_of_one_text() -> None:
    cands = [
        Candidate("de-CH", "7", "lexicon:numbers.7", speak="sieben"),
        Candidate("de-CH", "7", "slot:number"),
    ]
    jobs = build_jobs(cands, VOICES, "fake", "fake-1", {("de-CH", "7"): Tuning(speak="sieben.")})
    assert len(jobs) == 1
    assert jobs[0].spoken == "sieben." and jobs[0].sources == ("lexicon:numbers.7", "slot:number")


def test_voice_check_can_be_skipped_and_speak_is_trimmed(paths: Paths) -> None:
    write_tuning(paths, 'de-CH:\n  "x": {speak: " x. ", voice: missing}\n')
    assert load_tuning(paths, check_voices=False) == {("de-CH", "x"): Tuning(speak="x.", voice="missing")}


def test_unmatched_entries() -> None:
    jobs = build_jobs([Candidate("de-CH", "Kuh", "slot:word")], VOICES, "fake", "fake-1")
    tuning = {("de-CH", "Kuh"): Tuning(speak="Kuh."), ("de-CH", "Kuhh"): Tuning(speak="x")}
    assert unmatched(tuning, jobs) == [("de-CH", "Kuhh")]
