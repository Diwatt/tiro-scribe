"""Normalisation de texte commune à tous les modèles pour le WER étape 3.

Règles (identiques pour tous) :
1. minuscules ;
2. guillemets français « » supprimés, apostrophes unifiées (’ -> ') ;
3. traits d'union unifiés (-, –, — -> '-') puis traités comme séparateur ;
4. ponctuation et symboles supprimés (sauf lettres accentuées, chiffres, apostrophe interne) ;
5. nombres arabes -> toutes lettres en français (num2words, cardinal) ;
6. espaces compressés.

Le découpage de référence reste l'unité « mot » après normalisation.
"""

import re

from num2words import num2words

_CURLY_QUOTES = "«»“”\"«"
_APOSTROPHES = {"’": "'", "`": "'"}
_DASHES = {"–": "-", "—": "-", "‑": "-"}
_ALLOWED = re.compile(r"[^a-zà-öø-ÿ0-9' ]")


def normalize(text: str) -> str:
    lowered = text.lower()
    for quote in _CURLY_QUOTES:
        lowered = lowered.replace(quote, " ")
    for source, target in _APOSTROPHES.items():
        lowered = lowered.replace(source, target)
    for source, target in _DASHES.items():
        lowered = lowered.replace(source, target)
    stripped = lowered.replace("-", " ")
    stripped = _ALLOWED.sub(" ", stripped)
    with_numbers_converted = _convert_numbers(stripped)
    return re.sub(r"\s+", " ", with_numbers_converted).strip()


def _convert_numbers(text: str) -> str:
    tokens = text.split(" ")
    converted = []
    for token in tokens:
        if re.fullmatch(r"\d{1,6}", token):
            converted.append(num2words(int(token), lang="fr").replace("-", " "))
        else:
            converted.append(token)
    return " ".join(converted)
