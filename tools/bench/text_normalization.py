#!/usr/bin/env python3
"""Text normalization shared by the WER scorers."""

import re

from num2words import num2words


class TextNormalization:
    """Rules (identical for every model):
    1. lowercase;
    2. French guillemets removed, apostrophes unified;
    3. dashes unified then treated as separators;
    4. punctuation and symbols removed (accented letters, digits, inner apostrophe kept);
    5. Arabic numbers spelled out in French (num2words, cardinal);
    6. whitespace compressed."""

    CURLY_QUOTES = "«»“”\"«"
    APOSTROPHES = {"’": "'", "`": "'"}
    DASHES = {"–": "-", "—": "-", "‑": "-"}
    ALLOWED = re.compile(r"[^a-zà-öø-ÿ0-9' ]")

    @classmethod
    def normalize(cls, text: str) -> str:
        lowered = text.lower()
        for quote in cls.CURLY_QUOTES:
            lowered = lowered.replace(quote, " ")
        for source, target in cls.APOSTROPHES.items():
            lowered = lowered.replace(source, target)
        for source, target in cls.DASHES.items():
            lowered = lowered.replace(source, target)
        stripped = lowered.replace("-", " ")
        stripped = cls.ALLOWED.sub(" ", stripped)
        with_numbers_converted = cls.convert_numbers(stripped)
        return re.sub(r"\s+", " ", with_numbers_converted).strip()

    @staticmethod
    def convert_numbers(text: str) -> str:
        tokens = text.split(" ")
        converted = []
        for token in tokens:
            if re.fullmatch(r"\d{1,6}", token):
                converted.append(num2words(int(token), lang="fr").replace("-", " "))
            else:
                converted.append(token)
        return " ".join(converted)
