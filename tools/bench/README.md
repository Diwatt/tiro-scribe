# tools/bench — mesures et vérité terrain

Scripts de mesure : référence Mac (vérité terrain des validations), scorer des
runs device, profil par opération, fixture teacher-forcing.

## Contenu

| Fichier | Rôle |
|---|---|
| `generate_mac_reference_v3.py` | Génère `fixtures-local/mac_reference_v3.json` : décodage des 27 fenêtres v3 avec les processeurs de référence (ordre a′) — tokens, confiances, segments, gardes. |
| `score_free_decode_v3.py` | Scorer d'un run device : WER et concordance device vs Mac par fenêtre (w01 exclue de l'agrégat — voix sur le jingle). |
| `analyze_etdump.py` | Profil par opération depuis un ETDump (mesure B, coût par instance d'op). |
| `gen_device_teacher_forcing.py` | Génère la fixture teacher-forcing du bench 3.4 (mesure du pas natif, tokens imposés). |
| `text_normalization.py` | Normalisation de texte partagée du scorer. |

## Environnement

Python 3.12, dépendances figées dans `tools/requirements.txt` (venv git-ignoré) :

```sh
python3.12 -m venv tools/.venv
tools/.venv/bin/pip install -r tools/requirements.txt
```

## Commandes (depuis la racine du dépôt, via `pnpm heavy`)

```sh
# régénérer la référence Mac (27 fenêtres)
pnpm heavy mac-reference 40 tools/.venv/bin/python \
  tools/bench/generate_mac_reference_v3.py

# scorer un run device (archive tirée du téléphone)
tools/.venv/bin/python tools/bench/score_free_decode_v3.py <archive.json>

# profil par opération (ETDump)
tools/.venv/bin/python tools/bench/analyze_etdump.py <etdump.ET>
```

## Artefacts (hors dépôt, dans `fixtures-local/`)

`mac_reference_v3.json`, `device_teacher_forcing.json`, les dumps ETDump et les
archives de runs device (`*_results.json`).
