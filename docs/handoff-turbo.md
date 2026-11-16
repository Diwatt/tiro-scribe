# Handoff — Turbo Whisper et pipeline de transcription (mémoire de secours)

> Mémoire de secours : l'outil agentmemory est indisponible dans certaines sessions.
> Mettre à jour ce fichier à chaque fin d'étape. Complément de `docs/handoff-decoupage-v3.md`
> (découpe v3) et de `TODO.md` M1 (état turbo détaillé et daté).

## État au 15/11/2026

- **Commits des passes de renommage (branche `sauvegarde/pipeline-asr-v3`)** : `6920e26` (P1+P2 noms
  finaux), `d96ca2d` (fix masque actif + test non-régression), `9db4f75` (glossaire), `6bb6975`
  (**P3+P4 fusionnés** — la réécriture fichier par fichier rend les deux passes interdépendantes :
  les écrans P3 importent déjà `Screen/Display` et réciproquement ; un seul état compilable.
  Patient, TherapistAccessStatus, Screen/Display/, AppStartup, TherapistAccount, nbRetries ;
  correspondances D+A listées dans le message ; note retry_count en TODO §2 — pas de migration).
- **Étape 4 faite (15/11, commitée après corrections de F.)** :
  - `WhisperEngine` (`Asr/Whisper/WhisperEngine.ts`) — contrat `AsrEngine` : profil d'instance
    (`AsrEngineIdentity` injectée, fin des statiques), langue imposée via `AsrTranscribeOptions`,
    audio paddé par le moteur (`FixedLengthBuffer.fit`, refus > 30 s), `AsrTranscription` complet.
  - **Confiance mesurée** : `TokenScores.logProbabilityOf` (ln softmax du token choisi après
    application des règles) ; un segment porte exp(moyenne des log-probabilités de ses tokens) —
    base du marquage « incertain », plus jamais 1 constant. `languageProbability` **retirée du
    contrat** (langue toujours imposée, rien à mesurer) — `AsrTranscription` = segments + langue + report.
  - **Boucle cassée** : la répétition est coupée du texte (une occurrence du bloc conservé via
    `cutRepeatedBlock`) et le segment concerné porte `WhisperTranscriber.LOOP_BREAK_CONFIDENCE`
    (0,2). `WhisperRun` : le transcriber compte ses pas (priming + queue), le cap mémoire
    (`isTruncated`) et les gardes de boucle (`nbLoopBreaks`) ; `transcribe()` retourne le run.
  - Ids du bench : `WhisperTurboRunnerFactory` lit `generation_config.json` + `added_tokens.json`
    (Documents) via `WhisperModelSettings.fromAssets().withSuppressTokens()` — la suppression reste
    celle de la fixture. **Penser à pousser les 2 json dans Documents à côté des `.pte`.**
  - Tests : `WhisperEngine.test.ts` (8), `WhisperTranscriber.test.ts` sur `WhisperRun` (texte coupé,
    confiance 0,2), `TokenScores.logProbabilityOf` (3), harnais partagé
    `tests/helpers/WhisperTestBackend.ts` (backend .pte factice, émission programmable).
- **Audit des gardes anti-boucle (15/11, à la demande de F.)** : script `fixtures-local/measure_loop_guards.py`
  (réplique 1:1 de la boucle TS sous les .pte int8 v2, double passe gardée/libre) →
  `fixtures-local/loop_guards_v3_report.json`. Résultats sur les 27 fenêtres v3 : l'ancienne garde
  compression (> 1,35 sur tokens distincts) coupait **16/27 fenêtres saines à tort** (plancher du
  français : 1,39 ; max sain 2,13) ; la garde bloc (3×/2×) coupait une reprise réelle (« mais je » ×3) ;
  parole saine ≤ 3 répétitions de bloc ; la seule vraie boucle = w16 (ratio 16,0, « Oui » ×15 **après**
  la fin de la parole — rien de perdu) ; le gzip texte HF n'aurait jamais tiré, même dessus.
  **Refonte décidée (go F.)** : garde bloc supprimée, pas de filet gzip (lib inutile sur téléphone),
  critère unique ratio tokens-distincts > 5 (`LOOP_COMPRESSION_RATIO`, ajustable), coupure à
  l'occurrence unique du motif, `LOOP_BREAK_CONFIDENCE` sur le segment, `isTruncated` vrai, et
  **`loopBreakMs`** (temps du dernier timestamp) ajouté à `AsrTranscribeReport`/`WhisperRun` pour
  repérer une boucle en milieu de fenêtre. Pistes conditionnelles (relance depuis le dernier
  timestamp, texte daté au-delà du VAD) notées en TODO M1. Seuils à revalider sur la référence
  continue et le corpus clinique.
- Reste T1 : concordance Mac, puis WER device en décodage libre contre la référence continue
  (144 phrases). Ensuite T2 (catalogue + HardwareGuard), T3 (bascule pipeline), T4 (retrait Parakeet).
  **Bench device de décodage libre sur les 27 fenêtres v3 contre les décodages Mac v3 : go F., à construire.**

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

- **T1 — Décodeur libre de production [LIVRÉ 14/11, en attente de validation device]** :
  - `src/InferenceModel/Asr/WhisperTurboPrograms.ts` — driver machine : load encode + state, `encode(waveform)`,
    `fillCrossKv(encodings)` (contrat no-copy), `decodeStep(token, position)` → logits bruts ; validations schémas
    (fill sans sortie, write_mask → cacheLength, logits float32), garde position < cacheLength.
    ⚠️ fix 14/11 : `fillCrossKv` exige les encodings du `encode()` (TS2554 détecté par tsc — les sélections
    plus tôt avaient raté ce fix).
  - `src/InferenceModel/Asr/WhisperFreeDecoder.ts` — boucle libre greedy : prompt timestamps
    `[50258, 50265, 50360]`, processeurs HF avant chaque argmax, EOS, cap **224 tokens**, détection de
    boucle (12 répétitions consécutives), entrée float [-1, 1] validée ; découpe en segments datés
    (`WhisperSegment` : paire de timestamps fermée ; zéro perte — texte final fermé à 30 s).
  - Tests : `tests/InferenceModel/Asr/WhisperFreeDecoder.test.ts` (5 tests, fake backend programmable ;
    `FakeTensor.getData` discrimine l'union Float32/BigInt64 par double `instanceof`).
  - **À confirmer par la validation WER** : la liste `SUPPRESS_TOKENS` (50258–50364) est alignée sur
    whisper_decode.py de mémoire ; la référence continue (144 phrases) tranchera.
  - Reste : concordance avec le Mac (harnais decode_step vs python), WER device (144 phrases), puis T2.
- **T2 — Modèle de production + matériel** : `MAX_AUDIO_MS = 30 000`, `MODEL_NAME`/`MODEL_VERSION` turbo,
  entrée de catalogue · intégration `HardwareGuard` (1,1 Go de téléchargement, ~2,5 Go de pic mémoire)
  avec un seuil de RAM minimale.
- **T3 — Bascule pipeline** : fenêtre 30 s (`AudioCutterPolicy.forAsr`), réattribution des mots aux
  segments VAD par les timestamps Whisper, plusieurs `SpeechTurns` par run, WER/RTF/pic RSS vs Parakeet.
- **T4 — Retrait Parakeet** : décodeur TDT, plomberie `predict_lang`, entrée de catalogue, adaptateur
  1-unité-par-phrase. TODO M1 L94.

### Contrats prêts côté pipeline (déjà en place)

- **`AsrEngine` (étape 1 livrée 14/11)** — contrat moteur dans `src/InferenceModel/Asr/` (1 classe par
  fichier) : interface `AsrEngine` + dataclasses `AsrEngineIdentity`, `AsrEngineCapabilities` (identité
  en instance — **fin des statiques** côté pipeline), `AsrTranscribeOptions` (languageTags : 1 = imposée,
  plusieurs = détection restreinte, vide = libre), `AsrTranscribeDiagnostics` (nbEncode, nbDecodeSteps,
  nbGeneratedTokens, isTruncated, nbLoopBreaks, wallMs), `AsrTranscription` (segments + languageTag
  + languageProbability + diagnostics).
- **`SpeechSegment extends DatedText`** (ex-`AsrSegment` ; + `confidence`, ctor public — la factory
  redéfinie casse le static side TS2417) ; **`DatedText` déménagé** vers `src/InferenceModel/Asr/DatedText.ts`
  (ctor public), ré-exporté par le barrel Pipeline.
- **Principe dataclass (décision 14/11)** : `static create` **uniquement** quand il valide un invariant
  (ctor private alors — `WhisperSegment`, `AudioSegment`, `AsrRunInput`, `AudioCutterPolicy`) ; sans
  validation, ctor public direct. Appliqué au contrat moteur et au domaine diarize (`AsrEngineIdentity`,
  `AsrEngineCapabilities`, `AsrTranscribeOptions`, `AsrTranscribeDiagnostics`, `AsrTranscription`,
  `DatedText`, `StreamTranscription`, `AttributedDatedText`, `PhraseSpeaker`, `SpeakerOverlap`,
  `AsrRunMetric`). Reste à auditer : `AudioPhrase*`, `PreRoll`, autres domaines.
- **`ParakeetEngine`** (`Asr/Parakeet/`) : adaptateur minimal sur l'`Asr` existant — lit les statiques
  `Asr.MODEL_NAME/VERSION/MAX_AUDIO_MS/PROMPT_LANGUAGE`, 1 segment pleine fenêtre confidence 1 greedy,
  langue sans probabilité (null), options ignorées. Supprimé en T4.
- **`AsrTranscribeOptions`** — **langue imposée obligatoire** (`language`, décision 14/11 : plus de liste
  de candidates, plus de mode libre — le mode libre est ce qui a disqualifié Parakeet) ;
  `AsrEngineCapabilities` = { identity, maxAudioMs, timestamps } (languageTags supprimé).
- **`StreamTranscriber` réécrit** : ctor `(inputSource, engine, logger)` — chaque `AsrRunInput` = 1 appel
  `transcribe(encryptedPath, language)`, chaque `SpeechSegment` → 1 `SpeechTurn` (asrInput.startMs + segment,
  confidence du segment), identité via `capabilities.identity`. **`StreamTranscriberFactory`** construit le
  `ParakeetEngine` via Runtime et calibre `AudioCutterPolicy.forAsr(capabilities.maxAudioMs)`.
- `DatedText` ({ startMs, endMs, text }) = contrat générique « texte daté » : c'est ce que T1 devra
  produire (les segments datés de Whisper), et ce que la diarization découplée consomme déjà
  (`EncounterDiarizer.attributeSpeakers(DatedText[], path, voiceReference) → AttributedDatedText[]`).
- `SpeechTurn.speakerConfidence` : `null` avant diarisation, 0-1 après (1 = span mesuré, dilué si
  chevauchement ou label déduit, 0 = aucun voix mesurable). « Incertain » = seuil d'affichage (M4).
- Identité du modèle : maintenant lue depuis `capabilities.identity` (`AsrEngineIdentity`, ex-
  `AsrEngineSignature` ; les statiques `Asr.MODEL_NAME/` `MODEL_VERSION` ne restent lues que par
  l'adaptateur Parakeet) ; à terme l'identité vient de l'artefact téléchargé (TODO M2).
- **Code mort retiré (14/11)** : `AsrRunInput` ne porte plus `bucketTokenIdsPerSegment` / `toSpeechTurns` /
  `absoluteMsAt` / `segmentIndexAt` / `findSegmentAt` ; `Asr.ENCODER_FRAME_MS` n'a plus d'usage pipeline
  (la constante reste sur la classe, retirée en T4 avec Parakeet).
- **Langue ASR (décision 14/11, validée)** : langue imposée obligatoire dans le contrat (`AsrTranscribeOptions.language`),
  `ParakeetEngine` refuse toute langue ≠ `Asr.PROMPT_LANGUAGE`. **Modèle de données implémenté :**
  `Therapist.defaultLanguageTag` (défaut `fr` pour l'existant ; onboarding = un seul choix, `languages` retiré),
  `Encounter.languageTag` (défaut `fr` pour l'existant = langue du thérapeute ; préremplie depuis le
  thérapeute à la création par `recordTranscription`), `EncounterRepository.changeLanguage(encounter, tag)`
  → true = retranscription requise (séance déjà transcrite + langue changée ; confirmation utilisateur avant
  relance), changement libre avant traitement. Dev console : langue du thérapeute (`EncounterTranscribe`),
  plus de constante `fr` en dur.
- **Plan T1 corrigé (14/11) — la validation ne vient pas avant la fin des étapes ; sinon on mesurerait des
  bugs connus (accents cassés, ids en dur)** :
  1. ✅ décodeur libre (`WhisperFreeDecoder`) — fait ;
  2. ✅ **étape 2 — fait (14/11)** : `WhisperSpecialTokens` (ids lus depuis
     `generation_config.json` + `added_tokens.json` du modèle, Zod → `AsrException`,
     tags de langue normalisés `<|fr|>` → `fr`, `transcribePrompt(languageTag)`),
     processeurs de logits **paramétrés** (`TimestampLogitProcessor` /
     `SuppressTokensLogitProcessor` instances, plus aucun id en dur),
     `WhisperDecodeMode` enum (remplace l'union de strings), **WhisperTokenizer**
     BPE byte-level (alphabet GPT-2, UTF-8 décodé à la main — pas de TextDecoder
     sur Hermes, skip des added tokens). **Golden HF : 40 cas (2 modes × 20
     fenêtres) générés par WhisperTokenizerFast (transformers 5.23.0, venv
     `~/.venvs/tiro-whisper`) dans `tests/InferenceModel/Asr/fixtures/whisper_decode_golden.json`
     — concordance byte-for-byte**. `WhisperFreeDecoder` décode via le tokenizer
     Whisper (plus d'`AsrVocabulary` SentencePiece → accents intacts) et reçoit
     `decode(waveform, languageTag)` (langue imposée) ; suppress_tokens = liste
     de la config ; **le cap de tokens générés dérive de la capacité réelle du
     programme** (`getCacheLength() - prompt.length`) — pas de max_length HF (448)
     ni de constante 224 en dur. Bench : runner reçoit les processors injectés, modes enum,
     liste de suppression = celle du fixture (replay exact) ; ids turbo inline
     UNE fois dans `WhisperTurboRunnerFactory` (les fichiers tokenizer ne sont
     pas pushés sur device — étape 4 les lira du bundle) ;
  3. ✅ **étape 3 — faite (14/11)** : renommage par rôle métier (validé par F.) —
     `WhisperTranscriber` (ex-FreeDecoder, `transcribe(audio, langue)`), `WhisperModel`
     (ex-TurboPrograms, format vérifié en méthode privée), `NextWordBuffers`
     (buffers JS du pas alloués une fois, réécrits par mot — les tenseurs natifs
     restent recréés par pas : contrat RNE copy-in, pas d'écriture sur
     `ExecuTorchTensor`), `WhisperTextDecoder`, `WhisperModelSettings`,
     `WordChoiceRules` + `TimestampRules` + `ForbiddenTokens` + `TokenScores`,
     enum `TimestampsMode` (`WithTimestamps`/`WithoutTimestamps`, valeurs JSON
     inchangées) ; `WhisperSegment` supprimé → `DatedText`. Boucles : bloc de
     tokens répété (2–16 tokens, ×3 si bloc court, ×2 sinon) + ratio de
     compression Whisper (32 tokens, 1.35) ; l'ancienne garde « même token ×12 »
     subsumée et supprimée. **Glossaire français : `docs/glossaire-asr.md`**
     (décision : phrases FR dans le glossaire, commentaires de code en anglais —
     règle AGENTS.md préservée) ;
  3. **WhisperPrograms** (sans « Turbo »), tenseurs et masques réutilisés entre les pas, détection de
     boucles par séquences + ratio de compression ;
  4. **WhisperEngine** selon le contrat (langue imposée obligatoire) ;
  5. catalogue + HardwareGuard, repli sur small.
  Puis seulement : concordance Mac et WER device sur les 144 phrases.
- Découpe : `AudioCutterPolicy.forAsr(maxRunMs)` — la fenêtre d'entrée gelée du modèle actif est la
  seule propriété ASR de la politique (Parakeet = 28 000 ms, turbo exposera 30 000).
- **Devenu mort après l'étape 1 (nettoyage à proposer, pas exécuter)** : `AsrRunInput`
  `bucketTokenIdsPerSegment` / `toSpeechTurns` / `absoluteMsAt` / `segmentIndexAt` / `findSegmentAt`, et
  `Asr.ENCODER_FRAME_MS` côté pipeline.

### État du dépôt (14/11, fin d'après-midi — après renames finaux hors thread)

- **Lot hors thread de F. (commité avec son accord implicite de vérification, `6920e26`)** : noms
  finaux appliqués — `TokenRules` (ex-WordChoiceRules), `NextTokenStep` (ex-NextWordBuffers),
  `TokenScores` (classe du pas, `pickBest()` dedans), `TimedText` (ex-DatedText, Transcript/),
  `AttributedTimedText`, `AsrEngineProfile` (ex-Capabilities), `AsrTranscribeReport`
  (ex-Diagnostics), `FixedLengthBuffer` côté ExecuTorch. Vocabulaire de référence appliqué :
  `memorizeAudio` (= fill_cross_kv), `scoreNextTokens` (= decode_step), `pickBest` (= argmax),
  plus de « logits » dans les identifiants (réservé aux correspondances/noms .pte).
- **Fix masque séparé (`d96ca2d`)** : purge des positions actives entre deux fenêtres dans
  `NextTokenStep.prepare` (`fill(1, 0, position+1)` puis `fill(0, position+1)` — la mémoire du
  modèle est un singleton réutilisé) + test de non-régression deux-fenêtres (prouvé échouant sans
  le fix). **Bug d'alignement corrigé au même passage** : `blockRepeats` balaye le bloc
  (`offset < blockLength`), pas le total requis.
- **Correspondances code ↔ .pte** : lignes sur chaque méthode renommée + table dans
  `docs/glossaire-asr.md` (`9db4f75`). Bench : identifiants scores (plus de logits).
- **Piège majeur cette session : `git add -A` a avalé le travail EN COURS de F. hors thread**
  (renommage subjects→patients) dans un commit docs — réparé par `git reset HEAD~1` + add ciblé
  (`9db4f75`). **Règle : add ciblé fichier par fichier quand F. travaille en parallèle.**
- Suite complète verte : 134 suites / 1095 tests + tsc 0 erreur.
- **Étape 4 : voir la section 15/11 ci-dessus (faite).**

- Point de sauvegarde sur branche dédiée : le travail non commité (découpe v3, diarization découplée,
  signature ASR, coffre et routage à trois états, catch silencieux, docs) est découpé en commits
  thématiques — le découpage détaillé est dans la conversation de sauvegarde du 14/11.
- **Suite complète verte : 133 suites / 1087 tests (132 passées, 1 skipped suite, 6 skipped tests) + tsc 0 erreur** — critère
  « vert » = `pnpm check` (script réécrit : `tsc --noEmit && EXPO_OS=ios pnpm jest`, remplace biome).
- `stories/` couvert par tsc (tsconfig include) — un reste `selectedLanguages` y avait survécu.
- `Asr/` réorganisé : `Engine/` (5 dataclasses), `Transcript/` (DatedText, SpeechSegment),
  `Parakeet/` (adaptateur + famille TDT), `Whisper/` (7 fichiers), racine = `AsrEngine` + barrel.
- Langue imposée : `Therapist.defaultLanguageTag` (défaut fr), `Encounter.languageTag`,
  onboarding à choix unique, `EncounterRepository.changeLanguage` (booléen de relance, 3 tests).
  **Pas d'appelant UI** — écran détail + confirmation + runner prod = lot séparé à proposer.
- 1079 → 1072 : −11 = doublon `tests/Security/VaultGate.test.ts` (jamais commité, non récupérable),
  +4 = tests langue ; lot langue ne supprimait rien.
- `docs/handoff-decoupage-v3.md` § 6 : journal daté de la découpe v3 et de la diarization.

### Pièges récurrents (cette session)

- **WhisperTokenizer décode l'UTF-8 à la main** (pas de TextDecoder ni Buffer sur Hermes garantis ;
  RN 0.88 ne polyfille pas — vérifié dans Libraries). **À trancher sur device au prochain run bench** :
  logger `typeof TextDecoder` — si présent, swap de 2 lignes et le golden HF revalide. Limite test :
  le golden n'exerce que du 2-bytes (le corpus HF est normalisé, pas de « … »/« ») — les chemins
  3/4 bytes du décodeur restent non prouvés par test.

- `import type` sur une classe utilisée en **valeur** = `ReferenceError` runtime, souvent avalé par un
  `catch` (3 occurrences : `DatedText`, `AttributedDatedText`, `AppLogger`). Vérifier chaque import.
- **jest-expo/Babel ne typecheck pas** : un test vert ne prouve rien côté types — « vert » =
  `tsc --noEmit` **et** jest (`pnpm check`).
- Les erreurs du bridge crypto ne sont **pas** `instanceof Error` du royaume JS : classer sur le message
  (`CryptoEngine.isAuthenticationFailure`), jamais sur `instanceof`.
- Avant de créer ou réécrire un fichier : vérifier qu'il n'existe pas déjà (recherche complète — un
  `find_path` a raté `tests/State/Start/VaultGate.test.ts` et il a été écrasé ; récupéré via git).
- `edit_file` peut avaler un token voisin lors d'un remplacement multi-lignes : relire la zone éditée.
- Sélections utilisateur périmées : toujours relire le fichier réel avant d'éditer.
