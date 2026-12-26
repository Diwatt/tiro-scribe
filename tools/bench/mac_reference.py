#!/usr/bin/env python3
"""Reader for fixtures-local/mac_reference_v3.json."""

import json
from pathlib import Path


class MacReferenceReader:
    def __init__(self, path) -> None:
        self.path = Path(path)
        self.raw = json.loads(self.path.read_text(encoding='utf-8'))

    @property
    def by_window(self) -> dict[int, dict]:
        return {record['window']: record for record in self.raw['windows']}

    @property
    def excluded_window(self) -> int | None:
        return self.raw['meta'].get('knownLimitation', {}).get('window')

    @property
    def excluded_reason(self) -> str | None:
        limitation = self.raw['meta'].get('knownLimitation') or {}
        return limitation.get('reason')
