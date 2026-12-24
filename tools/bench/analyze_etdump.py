#!/usr/bin/env python3
"""Analyze an ETDump produced by an ExecuTorch runner (measure B, bench 3.4).

Reads the flatbuffer .etdump written by executor_runner via the 1.4.1
devtools Inspector, aggregates per-op inclusive times by op type, and
highlights the portable-op cost (layer_norm etc.) against the delegated
XNNPACK work.

Usage:
  tools/.venv/bin/python tools/bench/analyze_etdump.py <etdump file> [program name] [--out <csv path>]
"""

import argparse
import sys
from collections import defaultdict
from pathlib import Path


class EtdumpAnalyzer:
    REPO_ROOT = Path('/Users/florian/www/executorch')

    def collect_blocks(self, arguments):
        from executorch.devtools.inspector._inspector import Inspector

        inspector = Inspector(etdump_path=arguments.etdump_path)
        blocks = inspector.event_blocks
        if not blocks:
            raise SystemExit('ETDump contains no event blocks')

        selected = [block for block in blocks if not arguments.program_name or arguments.program_name in block.name]
        if not selected:
            names = ', '.join(block.name for block in blocks)
            raise SystemExit(f'no event block matches {arguments.program_name!r} (blocks: {names})')
        return selected

    def print_report(self, selected, per_type_ms, nb_by_type, total_ms) -> None:
        rows = sorted(per_type_ms.items(), key=lambda item: item[1], reverse=True)
        print(f'blocks analyzed: {[block.name for block in selected]}')
        print(f"{'op':<50} {'nb':>8} {'avg-total ms':>14} {'share %':>9}")
        for name, total in rows:
            nb = nb_by_type[name]
            share = 100.0 * total / total_ms if total_ms > 0 else 0.0
            print(f'{name[:50]:<50} {nb:>8} {total:>14.3f} {share:>9.2f}')
        print(f'\ntotal measured: {total_ms:.3f} ms across {sum(nb_by_type.values())} profiled events')

        layer_norm_ms = sum(total for name, total in per_type_ms.items() if 'layer_norm' in name)
        layer_norm_nb = sum(nb for name, nb in nb_by_type.items() if 'layer_norm' in name)
        print(f'layer_norm: {layer_norm_nb} calls, {layer_norm_ms:.3f} ms '
              f'({100.0 * layer_norm_ms / total_ms if total_ms > 0 else 0:.2f} %)')

    def write_csv(self, path, per_type_ms, nb_by_type) -> None:
        import csv

        rows = sorted(per_type_ms.items(), key=lambda item: item[1], reverse=True)
        with open(path, 'w', newline='', encoding='utf-8') as handle:
            writer = csv.writer(handle)
            writer.writerow(['op', 'nb_calls', 'total_avg_ms'])
            for name, total in rows:
                writer.writerow([name, nb_by_type[name], f'{total:.6f}'])
        print(f'wrote {path}')

    def run(self) -> int:
        sys.path.insert(0, str(self.REPO_ROOT))
        sys.path.insert(0, str(Path(__file__).resolve().parent))
        parser = argparse.ArgumentParser()
        parser.add_argument('etdump_path')
        parser.add_argument('program_name', nargs='?', default='')
        parser.add_argument('--out', default=None)
        arguments = parser.parse_args()

        selected = self.collect_blocks(arguments)
        per_type_ms = defaultdict(float)
        nb_by_type = defaultdict(int)
        for block in selected:
            for event in block.events:
                if event.perf_data is None:
                    continue
                per_type_ms[event.name] += float(event.perf_data.avg)
                nb_by_type[event.name] += 1

        total_ms = sum(per_type_ms.values())
        self.print_report(selected, per_type_ms, nb_by_type, total_ms)
        if arguments.out:
            self.write_csv(arguments.out, per_type_ms, nb_by_type)
        return 0


if __name__ == '__main__':
    sys.exit(EtdumpAnalyzer().run())
