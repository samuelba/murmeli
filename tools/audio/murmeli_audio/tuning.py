from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any

import yaml

from .config import LOCALES, Paths
from .voices import list_candidates

if TYPE_CHECKING:
    from .jobs import Job

FIELDS = ("speak", "voice")


@dataclass(frozen=True)
class Tuning:
    """Per-clip render tweak: a different spoken form and/or voice for one exact text."""

    speak: str | None = None
    voice: str | None = None


TuningMap = dict[tuple[str, str], Tuning]


def load_tuning(paths: Paths, check_voices: bool = True) -> TuningMap:
    file = paths.root / "tuning.yaml"
    if not file.exists():
        return {}
    data = yaml.safe_load(file.read_text(encoding="utf-8")) or {}
    if not isinstance(data, dict):
        raise ValueError("tuning.yaml: expected a mapping of locales")
    tuning: TuningMap = {}
    for locale, mapping in data.items():
        if locale not in LOCALES:
            raise ValueError(f"tuning.yaml: unsupported locale {locale!r}")
        if not isinstance(mapping or {}, dict):
            raise ValueError(f"tuning.yaml {locale}: expected a mapping of texts")
        voices = set(list_candidates(paths, locale)) if check_voices else None
        for text, entry in (mapping or {}).items():
            if not isinstance(text, str):
                raise ValueError(f"tuning.yaml {locale} {text!r}: quote the text so YAML keeps it a string")
            tuning[(locale, text)] = _entry(locale, text, entry, voices)
    return tuning


def unmatched(tuning: TuningMap, jobs: Iterable[Job]) -> list[tuple[str, str]]:
    texts = {(job.locale, job.text) for job in jobs}
    return sorted(key for key in tuning if key not in texts)


def _entry(locale: str, text: str, entry: Any, voices: set[str] | None) -> Tuning:
    where = f"tuning.yaml {locale} {text!r}"
    if not isinstance(entry, dict):
        raise ValueError(f"{where}: expected a mapping with speak and/or voice")
    unknown = set(entry) - set(FIELDS)
    if unknown:
        raise ValueError(f"{where}: unknown fields {sorted(unknown)}")
    if not entry:
        raise ValueError(f"{where}: needs speak or voice")
    for name in FIELDS:
        if name in entry and (not isinstance(entry[name], str) or not entry[name].strip()):
            raise ValueError(f"{where}: {name} must be a non-empty string")
    voice = entry.get("voice")
    if voice is not None and voices is not None and voice not in voices:
        raise ValueError(f"{where}: voice {voice!r} not found in voices/{locale}")
    speak = entry.get("speak")
    return Tuning(speak=speak.strip() if speak else None, voice=voice)
