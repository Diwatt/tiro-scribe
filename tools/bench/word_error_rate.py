#!/usr/bin/env python3
"""Word-level error rate shared by the scorers."""

from dataclasses import dataclass

from text_normalization import TextNormalization


@dataclass(frozen=True)
class EditCounts:
    hits: int
    substitutions: int
    deletions: int
    insertions: int

    @property
    def errors(self) -> int:
        return self.substitutions + self.deletions + self.insertions


class WordErrorRate:
    """One Levenshtein pass yields the full count breakdown; WER and token
    similarity derive from it."""

    @staticmethod
    def edit_counts(reference: list[str], hypothesis: list[str]) -> EditCounts:
        nb_ref, nb_hyp = len(reference), len(hypothesis)
        dp = [[EditCounts(0, 0, 0, 0)] * (nb_hyp + 1) for _ in range(nb_ref + 1)]
        for index in range(1, nb_ref + 1):
            dp[index][0] = EditCounts(0, 0, index, 0)
        for index in range(1, nb_hyp + 1):
            dp[0][index] = EditCounts(0, 0, 0, index)
        for ref_index in range(1, nb_ref + 1):
            for hyp_index in range(1, nb_hyp + 1):
                previous = dp[ref_index - 1][hyp_index - 1]
                if reference[ref_index - 1] == hypothesis[hyp_index - 1]:
                    substitution = EditCounts(
                        previous.hits + 1, previous.substitutions, previous.deletions, previous.insertions
                    )
                else:
                    substitution = EditCounts(
                        previous.hits, previous.substitutions + 1, previous.deletions, previous.insertions
                    )
                deletion = dp[ref_index - 1][hyp_index]
                deletion = EditCounts(
                    deletion.hits, deletion.substitutions, deletion.deletions + 1, deletion.insertions
                )
                insertion = dp[ref_index][hyp_index - 1]
                insertion = EditCounts(
                    insertion.hits, insertion.substitutions, insertion.deletions, insertion.insertions + 1
                )
                dp[ref_index][hyp_index] = min(substitution, deletion, insertion, key=lambda entry: entry.errors)

        return dp[nb_ref][nb_hyp]

    @classmethod
    def edit_distance(cls, reference: list[str], hypothesis: list[str]) -> int:
        return cls.edit_counts(reference, hypothesis).errors

    @classmethod
    def wer(cls, reference_text: str, hypothesis_text: str) -> float | None:
        reference = TextNormalization.normalize(reference_text).split()
        hypothesis = TextNormalization.normalize(hypothesis_text).split()
        if not reference:
            return None
        return cls.edit_distance(reference, hypothesis) / len(reference)
