# tools/export — export du modèle Whisper livré et ses validations

Le `.pte` de production est produit par ce dossier : c'est ici que vit la
définition du modèle livré (contrat des méthodes, recette de quantification).
Le choix du token est HORS du graphe : `decode_step` renvoie les scores bruts,
le choix appartient à `TokenRules` côté TS (décision 17/11 — plus aucune
logique dans le modèle). Le repli historique « policy in-graph » reste
archivé hors dépôt sous `turbo_state_xnnpack_8da8w-v2_ingraph.pte`.

## Contenu

| Fichier | Rôle |
|---|---|
| `export_turbo_pte_v2.py` | Export encoder + state program (XNNPACK, int8 8da8w-pc). Le state program expose `fill_cross_kv` et `decode_step` (scores bruts, contrat v2). |
| `test_policy_head.py` | Obsolète pour l'export livré : ne sert plus que contre le repli ingraph. Tests unitaires de la politique in-graph contre l'oracle `whisper_decode.apply_logit_processors` (ordre a′). |
| `validate_policy_loop.py` | Obsolète pour l'export livré : ne sert plus que contre le repli ingraph. Validation Mac des 27 fenêtres v3 avec `decode_step_policy`. |
| `whisper_decode.py` | Boucle de décodage TS de référence + `apply_logit_processors` (l'oracle des règles, ordre HF). |
| `gen_next_token_vectors.py` | Vecteurs oracle pour le picker C++ (`modules/next-token-picker/`) : états de grammaire + pièges de parité. |

## Dépendances

Python 3.12, dépendances figées dans `tools/requirements.txt` (venv git-ignoré) :

```sh
python3.12 -m venv tools/.venv
tools/.venv/bin/pip install -r tools/requirements.txt
```

## Commandes (depuis la racine du dépôt, tâches lourdes via `pnpm heavy`)

```sh
# tests unitaires de la politique (léger, eager) — repli ingraph uniquement
tools/.venv/bin/python tools/export/test_policy_head.py

# export quantifié (state seul : l'encode n'a pas changé)
pnpm heavy export-state-v3 40 tools/.venv/bin/python \
  tools/export/export_turbo_pte_v2.py --stages state --programs state --quantize 8da8w-v2

# validation Mac du repli ingraph sur les 27 fenêtres v3
pnpm heavy validate-policy-loop 40 tools/.venv/bin/python \
  tools/export/validate_policy_loop.py
```

## Artefacts (hors dépôt, dans `fixtures-local/`)

- `models/whisper-large-v3-turbo/` : le modèle HF (poids + `generation_config.json`).
- `turbo_encode_xnnpack_8da8w-v2.pte`, `turbo_state_xnnpack_8da8w-v2.pte` : les programmes.
- `mac_reference_v3.json` : la référence Mac (27 fenêtres) — régénérable par
  `tools/bench/generate_mac_reference_v3.py`.
- `podcast_windows/v3/` : les fenêtres audio.
