from __future__ import annotations

import logging
from collections.abc import Iterable
from dataclasses import dataclass
from pathlib import Path

import yaml

from .config import LOCALES, Paths
from .jobs import Job, job_key
from .state import file_sha256
from .voices import list_candidates

log = logging.getLogger(__name__)
HUMAN = "human"


@dataclass(frozen=True)
class HumanClip:
    key: str
    locale: str
    text: str
    source: Path
    sha256: str
    voice: str | None = None
    engine: str = HUMAN
    sources: tuple[str, ...] = ()

    @property
    def curated(self) -> bool:
        """A hand-picked TTS take rather than a recording of a person."""
        return self.voice is not None

    @property
    def status(self) -> str:
        return "ok" if self.curated else HUMAN


def load_overrides(paths: Paths, jobs: Iterable[Job]) -> list[HumanClip]:
    """Human recordings and curated TTS takes from human/overrides.yaml. They reuse the key of a matching job."""
    file = paths.human / "overrides.yaml"
    if not file.exists():
        return []
    data = yaml.safe_load(file.read_text(encoding="utf-8")) or {}
    job_by_text = {(job.locale, job.text): job for job in jobs}
    clips: list[HumanClip] = []
    for locale, mapping in data.items():
        if locale not in LOCALES:
            log.warning("overrides: unsupported locale %s, skipped", locale)
            continue
        for text, value in (mapping or {}).items():
            name, voice = (value.get("file"), value.get("voice")) if isinstance(value, dict) else (value, None)
            if not isinstance(name, str) or not name:
                log.warning("overrides: %s %r needs a file name, skipped", locale, text)
                continue
            if isinstance(value, dict) and "voice" in value and (not isinstance(voice, str) or not voice):
                log.warning("overrides: %s %r: voice must be a voice id, skipped", locale, text)
                continue
            source = (paths.human / locale / name).resolve()
            if not source.is_relative_to((paths.human / locale).resolve()) or not source.is_file():
                log.warning("overrides: %s/%s not found, skipped", locale, name)
                continue
            if voice is not None and voice not in list_candidates(paths, locale):
                log.warning("overrides: %s %r names voice %r, which is not in voices/%s", locale, text, voice, locale)
            sha = file_sha256(source)
            job = job_by_text.get((locale, str(text)))
            key = job.key if job else job_key(locale, str(text), HUMAN, HUMAN, sha[:16])
            if voice is None:
                clips.append(HumanClip(key, locale, str(text), source, sha))
            else:
                engine = job.engine if job else "qwen3"
                sources = job.sources if job else ()
                clips.append(HumanClip(key, locale, str(text), source, sha, voice, engine, sources))
    return clips
