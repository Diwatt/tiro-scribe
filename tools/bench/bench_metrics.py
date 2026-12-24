#!/usr/bin/env python3
"""bench-metrics-v1 event writer: one JSON line per measurement."""

import json
from pathlib import Path


class BenchMetrics:
    def __init__(self, path) -> None:
        self.path = Path(path)

    @staticmethod
    def event(run_id: str, metric: str, value, unit: str, labels: dict | None = None) -> dict:
        return {'run_id': run_id, 'metric': metric, 'value': value, 'unit': unit, 'labels': labels or {}}

    def write(self, events) -> None:
        self.path.write_text(
            ''.join(f'{json.dumps(event, ensure_ascii=False)}\n' for event in events),
            encoding='utf-8',
        )
