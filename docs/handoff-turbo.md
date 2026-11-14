# Handoff — Turbo Whisper et pipeline de transcription (mémoire de secours)

> Mémoire de secours : l'outil agentmemory est indisponible dans certaines sessions.
> Mettre à jour ce fichier à chaque fin d'étape. Complément de `docs/handoff-decoupage-v3.md`
> (découpe v3) et de `TODO.md` M1 (état turbo détaillé et daté).

## État au 14/11/2026

### Turbo Whisper (M1)

- **Bench device 3.4 : vert**. Mesure A relancée après le patch RNE — concordance device **98 %**
  (le compteur argmax 27 % du 11/11 venait de l'arena non partagée). Procédure : `docs/bench-turbo-3-4.md`.
- **Patch RNE `share_memory_arenas` appliqué** : `cpp/core/model.cpp` passe `share_memory_arenas = true`
  (param 6 du ctor Module), persisté via `pnpm patch`, rebuild natif gardé.
- **Harnais argmax corrigé** : `suppress_tokens` + règles timestamps avant l'argmax côté TS ;
  `device_teacher_forcing.json` régénéré avec les `.pte` de la variante testée.
- Quantification int8 8da8w-pc validée (encode 664 Mo) ; int4-g32 rejetée (cos 0,99495 vs fp32, WER 58 %) ;
  fp16 non supporté par le partitionner XNNPACK 1.4.1. **Attention** : les WER 18,9/18,2 % de la mesure
  initiale ont été mesurés sur l'ancienne découpe (perte de 11 % de la parole) — ils seront remplacés par
  la mesure contre la référence continue (144 phrases).
- **RTF et pic mémoire déjà mesurés** : RTF 0,71 nts / 1,15 ts, pic ~2,5 Go.
- **Reste avant le go intégration** : WER device en décodage libre (T1) et optimisation du pas de
  décodage (~58 ms par token, dominé par le nombre d'appels d'ops selon la mesure B).

### Plan T1–T4 validé (14/11) — intégration turbo

- **T1 — Décodeur libre de production** : nos `.pte` Whisper (`encode`, `fill_cross_kv`, `decode_step` —
  état gardé dans le programme ; **pas de « joint »**, c'est Parakeet) · tokenizer BPE · boucle
  autoregressive avec les règles de timestamps HF · limite des **224 tokens** · détection de boucles ·
  entrée audio en float [-1, 1]. Validation : concordance avec le Mac et **WER contre la référence
  continue (144 phrases)** — la référence sera exportée par l'utilisateur, la validation WER vient en dernier.
- **T2 — Modèle de production + matériel** : `MAX_AUDIO_MS = 30 000`, `MODEL_NAME`/`MODEL_VERSION` turbo,
  entrée de catalogue · intégration `HardwareGuard` (1,1 Go de téléchargement, ~2,5 Go de pic mémoire)
  avec un seuil de RAM minimale.
- **T3 — Bascule pipeline** : fenêtre 30 s (`AudioCutterPolicy.forAsr`), réattribution des mots aux
  segments VAD par les timestamps Whisper, plusieurs `SpeechTurns` par run, WER/RTF/pic RSS vs Parakeet.
- **T4 — Retrait Parakeet** : décodeur TDT, plomberie `predict_lang`, entrée de catalogue, adaptateur
  1-unité-par-phrase. TODO M1 L94.

### Contrats prêts côté pipeline (déjà en place)

- `DatedText` ({ startMs, endMs, text }) = contrat générique « texte daté » : c'est ce que T1 devra
  produire (les segments datés de Whisper), et ce que la diarization découplée consomme déjà
  (`EncounterDiarizer.attributeSpeakers(DatedText[], path, voiceReference) → AttributedDatedText[]`).
- `SpeechTurn.speakerConfidence` : `null` avant diarisation, 0-1 après (1 = span mesuré, dilué si
  chevauchement ou label déduit, 0 = aucun voix mesurable). « Incertain » = seuil d'affichage (M4).
- Signature du modèle : `Asr.MODEL_NAME`/`MODEL_VERSION` tamponnées dans `StreamTranscription` par le
  `StreamTranscriber` ; à terme la signature vient de l'artefact téléchargé (TODO M2).
- Découpe : `AudioCutterPolicy.forAsr(maxWindowMs)` — la fenêtre d'entrée gelée du modèle actif est la
  seule propriété ASR de la politique (Parakeet = 28 000 ms, turbo exposera 30 000).

### État du dépôt (14/11)

- Point de sauvegarde sur branche dédiée : le travail non commité (découpe v3, diarization découplée,
  signature ASR, coffre et routage à trois états, catch silencieux, docs) est découpé en commits
  thématiques — le découpage détaillé est dans la conversation de sauvegarde du 14/11.
- Suite complète verte : 129 suites / 1067 tests (1 skipped, 6 skipped).
- `docs/handoff-decoupage-v3.md` § 6 : journal daté de la découpe v3 et de la diarization.

### Pièges récurrents (cette session)

- `import type` sur une classe utilisée en **valeur** = `ReferenceError` runtime, souvent avalé par un
  `catch` (3 occurrences : `DatedText`, `AttributedDatedText`, `AppLogger`). Vérifier chaque import.
- Les erreurs du bridge crypto ne sont **pas** `instanceof Error` du royaume JS : classer sur le message
  (`CryptoEngine.isAuthenticationFailure`), jamais sur `instanceof`.
- Avant de créer ou réécrire un fichier : vérifier qu'il n'existe pas déjà (recherche complète — un
  `find_path` a raté `tests/State/Start/VaultGate.test.ts` et il a été écrasé ; récupéré via git).
- `edit_file` peut avaler un token voisin lors d'un remplacement multi-lignes : relire la zone éditée.
- Sélections utilisateur périmées : toujours relire le fichier réel avant d'éditer.
