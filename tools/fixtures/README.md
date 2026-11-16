# tools/fixtures — préparation des données de test et mesures associées

Fenêtres audio, référence continue de transcription et calibrage des gardes
anti-boucle.

## Contenu

| Fichier | Rôle |
|---|---|
| `podcast_source_windows_v3.py` | Découpe la source podcast en les 27 fenêtres v3 (`fixtures-local/podcast_windows/v3/`). |
| `segment_histogram.py` | Histogramme des segments (appui de la découpe). |
| `transcribe_continuous_reference.py` | Transcription continue de référence (WER contre les 144 phrases du thérapeute). |
| `measure_loop_guards.py` | Mesure des seuils des gardes anti-boucle sur les fenêtres réelles. |
| `export_grammar_states.py` | Exporte la séquence des états de grammaire (5 scalaires par pas) depuis la référence Mac — fixture du test Jest `GrammarState`. |

## Environnement

Python 3.12, dépendances figées dans `tools/requirements.txt` (venv git-ignoré) :

```sh
python3.12 -m venv tools/.venv
tools/.venv/bin/pip install -r tools/requirements.txt
```

## Commandes (depuis la racine du dépôt, tâches lourdes via `pnpm heavy`)

```sh
# découpe des 27 fenêtres v3 (source audio dans fixtures-local/)
pnpm heavy windows-v3 40 tools/.venv/bin/python \
  tools/fixtures/podcast_source_windows_v3.py

# export des états de grammaire pour le test Jest
tools/.venv/bin/python tools/fixtures/export_grammar_states.py
```

## Artefacts (hors dépôt, dans `fixtures-local/`)

`podcast_windows/v3/*.wav` + `windows.json`, l'audio source, la référence
continue (`continuous_reference.json`).
