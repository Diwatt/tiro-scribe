# tools/export — export du modèle Whisper livré et ses validations

Le `.pte` de production est produit par ce dossier : c'est ici que vit la
définition du modèle livré (contrat des méthodes, politique de choix du token
in-graph, recette de quantification).

## Contenu

| Fichier | Rôle |
|---|---|
| `export_turbo_pte_v2.py` | Export encoder + state program (XNNPACK, int8 8da8w-pc). Le state program expose `fill_cross_kv`, `decode_step` (contrat v2) et `decode_step_policy` (choix du token in-graph, option C — cf. `docs/execution-stack-whisper.md` §5). |
| `test_policy_head.py` | Tests unitaires de la politique in-graph contre l'oracle `whisper_decode.apply_logit_processors` (ordre des règles a′) : chaque branche de grammaire + les pièges de parité (supprimé qui bascule le gate, supprimé jamais choisi, segment ouvert, marqueur, tie-break). |
| `validate_policy_loop.py` | Validation Mac : re-décode les 27 fenêtres v3 avec `decode_step_policy` et compare à `fixtures-local/mac_reference_v3.json` (tokens stricts, ln p < 1e-4, segments). |
| `whisper_decode.py` | Boucle de décodage TS de référence + `apply_logit_processors` (l'oracle des règles, ordre HF). |

## Dépendances

Python 3.12, dépendances figées dans `tools/requirements.txt` (venv git-ignoré) :

```sh
python3.12 -m venv tools/.venv
tools/.venv/bin/pip install -r tools/requirements.txt
```

## Commandes (depuis la racine du dépôt, tâches lourdes via `pnpm heavy`)

```sh
# tests unitaires de la politique (léger, eager)
tools/.venv/bin/python tools/export/test_policy_head.py

# export quantifié (state seul : l'encode n'a pas changé)
pnpm heavy export-state-v3 40 tools/.venv/bin/python \
  tools/export/export_turbo_pte_v2.py --stages state --programs state --quantize 8da8w-v2

# validation Mac sur les 27 fenêtres v3
pnpm heavy validate-policy-loop 40 tools/.venv/bin/python \
  tools/export/validate_policy_loop.py
```

## Artefacts (hors dépôt, dans `fixtures-local/`)

- `models/whisper-large-v3-turbo/` : le modèle HF (poids + `generation_config.json`).
- `turbo_encode_xnnpack_8da8w-v2.pte`, `turbo_state_xnnpack_8da8w-v2.pte` : les programmes.
- `mac_reference_v3.json` : la référence Mac (27 fenêtres) — régénérable par
  `tools/bench/generate_mac_reference_v3.py`.
- `podcast_windows/v3/` : les fenêtres audio.
