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
| `export_turbo_pte_v2.py` | Export encoder + state program (XNNPACK, int8 8da8w-pc). Le state program expose `fill_cross_kv` et `decode_step` (scores bruts, contrat v2). Front-end mel : sous-classe op-safe de `WhisperAudioProcessor` d'ExecuTorch. |
| `export_parakeet_ultra_pte.py` | Export du bundle Parakeet-ultra int8 8da8w : `encoder.pte` (int8), `decoder.pte` et `joint.pte` (fp32 XNNPACK), `tokenizer.json`, `generation_config.json` TDT et SHA-256. |
| `test_policy_head.py` | Obsolète pour l'export livré : ne sert plus que contre le repli ingraph. Tests unitaires de la politique in-graph contre l'oracle `whisper_decode.apply_logit_processors` (ordre a′). |
| `validate_policy_loop.py` | Obsolète pour l'export livré : ne sert plus que contre le repli ingraph. Validation Mac des 27 fenêtres v3 avec `decode_step_policy`. |
| `whisper_decode.py` | Boucle de décodage TS de référence + `apply_logit_processors` (l'oracle des règles, ordre HF) — classe `WhisperDecoder`. |
| `whisper_contract.py` | Contrat partagé Whisper turbo (`WhisperContract`, `DecoderGeometry`, `WhisperPrograms`) : token ids, géométrie, padding, pas de décodage, état de grammaire, gardes de boucle, chargement des programmes. |
| `whisper_reference.py` | Décodeur de référence simple passe (`ReferenceDecoder`) : gardes TS, choix par processeurs HF, découpage en segments — partagé par le générateur de référence et les validations état/policy. |
| `export_campp_pte.py` | Export CAM++ (VoxCeleb) en `.pte` XNNPACK à axe temporel figé (`--frames`, 250 = 2,5 s) : fige le ONNX dynamique via onnxsim, convertit avec onnx2torch, vérifie la parité ORT/ET et écrit `speaker-id-artifacts.sha256`. |
| `export_silero_vad_pte.py` | Export Silero VAD 16 kHz v6.3 (`silero_vad_16k_op15.onnx`) en `.pte` XNNPACK : replie `sr` en constante 16000, fige les formes `[1, 576]` / `[2, 1, 128]`, valide ORT/ET bruit + parole + silence et écrit `vad-artifacts.sha256`. |
| `parakeet_bundle.py` | Contrat partagé du bundle Parakeet-ultra (`ParakeetBundle`) : fichiers, SHA-256, fenêtre mel, parité encodeur. |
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

# export du bundle Parakeet-ultra int8 8da8w (sortie fixtures-local/parakeet-ultra-int8/)
pnpm heavy export-parakeet-ultra 40 tools/.venv/bin/python \
  tools/export/export_parakeet_ultra_pte.py

# export CAM++ fenêtre fixe 250 frames (sortie fixtures-local/speaker_id/)
pnpm heavy export-campp 40 tools/.venv/bin/python \
  tools/export/export_campp_pte.py --frames 250

# export Silero VAD v6.3 16 kHz (sortie fixtures-local/vad/)
pnpm heavy export-vad 40 tools/.venv/bin/python \
  tools/export/export_silero_vad_pte.py \
  --verify-source-sha 59892301a48e373121ff29ef512598b4e5ff7ebba1a461e05d490fb3c21b354b
```

## Artefacts (hors dépôt, dans `fixtures-local/`)

- `models/whisper-large-v3-turbo/` : le modèle HF (poids + `generation_config.json`).
- `turbo_encode_xnnpack_8da8w-v2.pte`, `turbo_state_xnnpack_8da8w-v2.pte` : les programmes.
- `mac_reference_v3.json` : la référence Mac (27 fenêtres) — régénérable par
  `tools/bench/generate_mac_reference_v3.py`.
- `podcast_windows/v3/` : les fenêtres audio.
- `parakeet-ultra-int8/` : le bundle Parakeet-ultra (`encoder.pte`, `decoder.pte`,
  `joint.pte`, `tokenizer.json`, `generation_config.json`), ses SHA-256
  (`parakeet-ultra-artifacts.sha256`), `export_report.json` et `validation.json`.
- `speaker_id/` : `voxceleb_CAM++.onnx` (source dynamique), `campp_static_T250.onnx`,
  `voxceleb_CAM++_xnnpack.pte` (250 frames) et `speaker-id-artifacts.sha256`.
- `vad/` : `silero_vad_16k_op15.onnx` (v6.3), `silero_vad_16k_op15_flat.onnx`
  (`sr` replié + formes figées), `silero_vad_v63_xnnpack.pte` et `vad-artifacts.sha256`.
