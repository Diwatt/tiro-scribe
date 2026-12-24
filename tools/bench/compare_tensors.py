#!/usr/bin/env python3
"""Pairwise numeric comparison of tensor dumps in .npy format.

Loads one reference .npy and one or more candidate .npy files (same shape) and
prints, per candidate and per tensor kind:
  nonfinite  NaN/Inf count on each side (reported, never crashes the run);
  cosine     similarity over the finite entries (1.0 = identical direction);
  maxAbsDiff largest absolute difference over the finite entries, with index;
  meanAbs    mean absolute difference over the finite entries.

Any float32/float64 dump works — device captures (bench_p1_*.npy from
BenchCapture), numpy saves, anything else .npy.

Usage:
  tools/.venv/bin/python tools/bench/compare_tensors.py <reference.npy> <candidate.npy> [...] [--out metrics.jsonl]
Output: console report, one block per candidate; with --out, the same numbers
appended as bench-metrics-v1 events (run_id = candidate file stem).
"""

import sys
from pathlib import Path

import numpy as np

from bench_metrics import BenchMetrics


class TensorComparator:
    def compare(self, reference: np.ndarray, candidate: np.ndarray, run_id: str, reference_name: str,
                candidate_name: str, metrics_out) -> None:
        if reference.shape != candidate.shape:
            raise SystemExit(f'shape mismatch: reference {reference.shape} vs candidate {candidate.shape}')
        nb_nonfinite_ref = int(np.size(reference) - np.count_nonzero(np.isfinite(reference)))
        nb_nonfinite_cand = int(np.size(candidate) - np.count_nonzero(np.isfinite(candidate)))
        finite = np.isfinite(reference) & np.isfinite(candidate)
        ref = reference[finite].astype(np.float64)
        cand = candidate[finite].astype(np.float64)
        diff = np.abs(ref - cand)
        argmax = int(np.flatnonzero(finite)[int(np.argmax(diff))])
        print(f'  nonfinite  ref={nb_nonfinite_ref} cand={nb_nonfinite_cand}')
        labels = {'ref': reference_name, 'cand': candidate_name}
        metrics_out.append(BenchMetrics.event(run_id, 'tensor_nonfinite_cand', nb_nonfinite_cand, 'count', labels))
        norm_ref = float(np.linalg.norm(ref))
        norm_cand = float(np.linalg.norm(cand))
        if norm_ref == 0 or norm_cand == 0:
            print(f'  cosine     indeterminate — norm ref={norm_ref:.3e} cand={norm_cand:.3e} (an all-zero side)')
        else:
            cosine = np.dot(ref, cand) / (norm_ref * norm_cand)
            print(f'  cosine     {cosine:.8f}')
            metrics_out.append(BenchMetrics.event(run_id, 'tensor_cosine', float(cosine), 'ratio', labels))
        max_abs = float(np.max(diff))
        mean_abs = float(np.mean(diff))
        print(f'  maxAbsDiff {max_abs:.3e} @{argmax}')
        print(f'  meanAbs    {mean_abs:.3e}')
        metrics_out.append(BenchMetrics.event(run_id, 'tensor_max_abs_diff', max_abs, 'raw', labels))
        metrics_out.append(BenchMetrics.event(run_id, 'tensor_mean_abs', mean_abs, 'raw', labels))

    def run(self, argv: list[str]) -> None:
        if '--out' in argv:
            out_index = argv.index('--out')
            metrics_path = Path(argv[out_index + 1])
            del argv[out_index:out_index + 2]
        else:
            metrics_path = None
        if len(argv) < 3:
            raise SystemExit(__doc__)
        paths = argv[1:]
        reference = np.load(paths[0])
        reference_name = Path(paths[0]).name
        print(f'reference: {paths[0]} shape={reference.shape} dtype={reference.dtype}')
        metrics = []
        for path in paths[1:]:
            candidate = np.load(path)
            candidate_name = str(path)
            candidate_dir = Path(path).parent.name
            run_id = f'{candidate_dir}-{Path(path).stem}'
            print(f'\n=== {path} vs {paths[0]} ===')
            self.compare(reference, candidate, run_id, reference_name, candidate_name, metrics)
        if metrics_path is not None:
            BenchMetrics(metrics_path).write(metrics)
            print(f'\nbench metrics -> {metrics_path}')


if __name__ == '__main__':
    TensorComparator().run(sys.argv)
