# Handoff — Turbo Whisper et pipeline de transcription (mémoire de secours)

> Mémoire de secours : l'outil agentmemory est indisponible dans certaines sessions.
> Mettre à jour ce fichier à chaque fin d'étape. Complément de `docs/handoff-decoupage-v3.md`
> (découpe v3) et de `TODO.md` M1 (état turbo détaillé et daté).
>
> **Structure : « État actuel » en tête, seule section à faire foi. Tout ce qui suit
> est un journal daté, marqué « historique » — peut être obsolète, ne pas s'y fier.**

## État actuel (au 17/11 matin) — seule section à faire foi

### Comparaison export amont (17/11) — arbitrage en attente

- Journée-box comparaison optimum-executorch (HF) + SWM vs export maison :
  **terminée, rapport dans `docs/comparaison-export-amont.md`**. Verdict :
  ne PAS adopter l'amont (contrat repasse les encodings à chaque pas →
  cross-attention recalculée par token = 217–221 ms/pas Mac, ~20× notre
  10,9 ms ; WER texte 45–57 % vs référence ; log-mel hors graphe ; SWM sans
  turbo, cap 128 tokens). Garder le nôtre ; seul actionable : notre recette
  `8da4w-v2` (déjà écrite dans `export_turbo_pte_v2.py`, jamais produite) →
  export paire + validation 27 fenêtres + bench Pixel si F. va au-delà.
- Environnement amont reproductible : venv `tools/.venv-optimum` (ignoré
  git) superposé à `tools/.venv` via `sys.path`, stack amont exacte torch
  2.12.0 / executorch 1.3.1 / torchao 0.17.0 / transformers 5.0.0rc1
  (`install_dev.py` HF) + `FLATC_EXECUTABLE` pointé sur le binaire de 1.4.1
  (le wheel 1.3.1 n'en embarque pas). Notre executorch 1.4.1 REFUSE l'export
  amont (torch 2.14 refuse la mutation de `cumulative_length`). Scripts
  scratch dans `.tmp-bench/` : `optimum_export_turbo.py` (fp32 + 8da4w
  produits dans `fixtures-local/optimum_export/`), `optimum_harness.py`,
  `optimum_score_text.py`. À promouvoir dans `tools/bench/` si F. garde la
  comparaison sous la main.

### Décision 17/11 — politique en C++ (Nitro), decode_step_policy abandonné

- **Le choix du token suivant (grammaire, interdits, argmax, confiance) sort du
  graphe et sort de TS : il va en C++ dans un module Nitro maison** (modèle :
  `modules/mel-spectrogram/`, cœur C++ partagé iOS/Android, nom proposé
  `NextTokenPicker`, `modules/next-token-picker/`). Aucune logique ajoutée dans
  le modèle exporté : le state ne garde que `fill_cross_kv` + `decode_step`
  (scores bruts). La seule divergence restante vs l'amont = le cache
  cross-attention rempli une fois par fenêtre.
- Appel **synchrone** par pas (pas de Promise) : scores en ArrayBuffer lu sur
  place, 5 scalaires de grammaire en paramètres → token + log-probabilité.
  Sémantique exacte de `TokenRules.decideNextToken` (ordre a′ : grammaire →
  masse AVANT suppressions → suppressions → argmax égalité = plus petit id),
  **confiance exacte** (logsumexp complet, l'approximation candidats TS
  disparaît), zéro allocation par appel, aucun id en dur. Gardes anti-boucle
  et coupe de motif restent en TS.
- Worklet : support **officiel et installé** — Nitro 0.37.2 appelle
  `installWorkletsSupport()` à l'import (index.ts:12), qui enregistre un
  `registerCustomSerializable` auprès de react-native-worklets 0.13.1 (export
  vérifié) : les HybridObjects capturés dans un worklet sont packés sur le
  runtime JS et unpackés côté worklet ; méthodes sync = exécution JSI directe
  sur le fil appelant. Contrainte connue : un ArrayBuffer n'est lisible que
  sur le fil de son runtime → au chantier worklet, **toute** la boucle (RNE +
  picker) devra tourner sur le fil worklet. Ping device à prévoir en P6.
- **whisper.cpp écarté (17/11 aprèm)** : comparaison règle par règle de
  `whisper_process_logits` (v1.9.5, commit `d1be6fde11ac`, `whisper.cpp:6338–6560`,
  MIT) contre l'oracle `apply_logit_processors` (ordre a′). Écarts : D1 marqueur
  masqué inconditionnellement (chez nous scorable en timestamps mode — sans
  effet pratique) ; D2 garde max_tokens inerte par défaut ; D3 suppressions en
  dur {sot, nosp, solm, translate, transcribe, prev, langues} vs liste du
  modèle (écarts dans les deux sens) ; D4 clamp initial identique par défaut ;
  D5 pas de masque texte au premier pas (chez nous masqué) ; D6 monotonie par
  fenêtre seek (`[beg, beg+delta/2)`) vs dernier timestamp émis ; D7
  suppressions AVANT le gate (un supprimé ne pèse jamais) vs a′ (il pèse,
  jamais choisi). Il faudrait le réécrire → vendorisation abandonnée, clone
  `.tmp-bench/whisper.cpp/` supprimé.
- **Programme 17/11 soir — EXÉCUTÉ. Verdict lot 0 : le C++ ne se justifie pas,
  TS conservé (proposition d'archivage en attente de go)** :
  0. Revert production fait : `decode_step` + `TokenRules.decideNextToken` une
     passe (option C neutralisée, `TimestampRules.grammarStateFor` conservé),
     compteur `nbSpecialTokens` ajouté (WhisperRun → AsrTranscribeReport),
     backend de test neutralisé. Strip du script d'export fait (PolicyHead,
     `decode_step_policy`, validateurs policy retirés ; README à jour). Ré-
     export du state fait : 440 042 728 octets, MD5 `37d61394…` — identique au
     `turbo_state_nopolicy.bak` du Pixel (restauré comme state actif ; le
     `.pte` policy reste archivé sur le Mac sous `turbo_state_xnnpack
     _8da8w-v2_ingraph.pte`, MD5 `42760c80…`). Validation Mac (nouveau
     `tools/bench/validate_state_v2.py`, lecture seule) : **27/27 fenêtres,
     0 diff de tokens, ln p bit-identiques** →
     `fixtures-local/state_nopolicy_validation.json`.
  1. **Lot 0 mesuré** (run 2 à froid 29,6 °C ; le run 1 était biaisé —
     l'instrumentation comptait le natif deux fois, corrigée puis retirée).
     Médianes sur 3 904 pas : **decode_step natif 68,0 ms (80,9 %) / lecture
     scores JS 0,0 ms (0,1 %) / decideNextToken 16,0 ms (19,0 %)**. La partie
     3 ne fait pas l'essentiel → critère d'arrêt déclenché. Parité : 0 diff
     vs run du 16/11 matin ; WER 2,77 % vs Mac (w01 exclue) ; w16 : 0 coupe
     device (stable, décision près du seuil). RTF 0,99/1,075 — thermique
     dégradée en fin (encode +64 %/+99 %, batterie → 38,3/38,9 °C, statut
     NONE → LIGHT). VmHWM fin 2,61/2,71 Go. Archives :
     `free_decode_v3_results_lotsplit.json` (v1 biaisée, MD5 `6043adac…`) et
     `_lotsplit2.json` (v2 propre, MD5 `b86e06b6…`).
  2. Lot 1 NON entrepris. Gain maximal théorique (politique à 0) ≈ **9,3 % du
     RTF total** (62,2 s / 668,7 s) — sous le critère d'arrêt des 10 %, et le
     natif (81 % du pas) n'est pas touché.
  Arbitrage F. (17/11 soir) : **verdict accepté — TokenRules reste en TS**.
  Lot A **archivé** sur la branche `archive/next-token-picker` (commit
  `06ad6df`, 22 fichiers, 1 143 lignes : module C++, harnais de parité +
  vecteurs, générateur) — **non fusionnée, non poussée**. État au moment de
  l'archivage : 15/15 vecteurs oracle (écarts de confiance 1e-9..1e-14 vs
  float64), jamais monté sur le téléphone. À reprendre si : téléphone
  d'entrée de gamme trop lent, ou besoin d'un résultat rapide après la
  séance. `check:native` débranché de `pnpm check` (le hunk scripts de
  package.json n'a jamais été dans HEAD — retiré du working tree, rien à
  commiter). Instrumentation TEMP retirée après mesure (relecture + pnpm
  check vert ; pas de MD5 de référence possible, working tree non commité).
- **Note mémoire (surveillance n° 1 pour l'entrée de gamme)** : VmHWM
  2,6–2,7 Go en fin de run free decode (2,61 Go run 1, 2,71 Go run 2) — le
  chiffre à surveiller en premier sur les téléphones d'entrée de gamme,
  avant toute question de vitesse. À suivre par relevé périodique de VmRSS
  pendant le chantier worklet (P6).

- **Lot A fait (17/11, non commité — go attendu)** : cœur C++ en miroir du TS
  (1 classe par fichier, mêmes noms de domaines, zéro fonction libre, zéro
  constante module — voir règle SOLID demandée par F.) :
  `modules/next-token-picker/cpp/{WhisperModelSettings,GrammarState,
  NextTokenDecision}.hpp` (structs), `{NextTokenZones,TimestampRules,
  ForbiddenTokens,TokenRules}.{hpp,cpp}`. TokenRules = scan/gate/argmax +
  **confiance exacte logsumexp** (pas d'approximation candidats — le
  CONFIDENCE_CUTOFF TS n'existe pas côté C++) ; validateLayout dans le
  constructeur ; ForbiddenTokens.prepare(nbScores) idempotent appelé au début
  de chaque pick. La façade NextTokenPickerCore initiale a été supprimée : le
  lot B (HybridNextTokenPicker) tiendra un TokenRules directement. harnais de parité
  `tests/NextTokenPicker/` (binaire cmake, lancé par `pnpm run check:native`,
  chaîné dans `pnpm check` avant jest ; build dans
  `node_modules/.cache/next-token-picker` — un build dans tests/ serait scanné
  par tsc à cause du `compiler_depend.ts` de CMake) ; générateur de vecteurs
  `tools/export/gen_next_token_vectors.py` (oracle =
  `apply_logit_processors`, settings lus dans generation_config/added_tokens
  du modèle) → `tests/NextTokenPicker/vectors/trap_cases.tkv` (15 cas
  versionnés). **15/15 tokens identiques, écarts de confiance 1e-9..1e-14**.
  Notes : confiance attendue calculée en float64 (le float32 de la référence
  porte ~3e-4 d'erreur d'accumulation sur les masses plates synthétiques —
  les tokens restent choisis sur les scores float32 comme en production) ;
  220 n'est PAS dans suppress_tokens (begin-suppress seulement) ; en segment
  fermé TOUTE la région ts est masquée.

### Dépôt

- Branche `sauvegarde/pipeline-asr-v3`, HEAD `1c99ec9`. Commits récents : `1c99ec9`
  (feat asr : WhisperEngine sur decode_step_policy), `2635fd2` (docs : versionnement tools/),
  `600f243` (fix export : PolicyHead par bornes), avant : `b016cf2` (arbitrage P6.0),
  `fa4de56` (protocole bench), `08498f2` (pile d'exécution), `69a8004` (buffers du pas),
  `78f9e81` (politiques fusionnées), `331f47e` (fix boot).
- Worktree : `biome.json`, `AudioSegmentExtractor.ts`, `PcmDecoder.ts`, `VoiceCalibrationRecorder.ts`
  modifiés par F. + fichiers Argent (`.agents/skills/*`, `package.json`, `pnpm-lock.yaml`,
  `skills-lock.json`) — **ne jamais les stager**.
- `tools/` versionné (export, bench, fixtures ; `requirements.txt` figé ; `tools/.venv` créé,
  `__pycache__/` et `tools/.venv/` ignorés). Les artefacts lourds restent dans `fixtures-local/`.
- Vert = `pnpm check` (tsc + jest) : 1130 tests (6 ignorés).
- **agentmemory indisponible dans ces sessions : ce fichier fait foi.**

### Option C active : choix du token dans le graphe (decode_step_policy)

- Le `.pte` state v2 (440,9 Mo, régénéré le 16/11 soir) expose `fill_cross_kv`, `decode_step`
  (contrat v2 inchangé) et **`decode_step_policy`** : entrées decode_step + `grammar_state`
  i64 [5] (last_is_ts, penult_is_ts, last_ts_id ou -1, first_step, timestamps_mode) ; sorties
  token i64 [1] + log-probabilité exacte f32 [1]. Ordre a′ dans le graphe : grammaire (masque
  fusionné en un seul where [V], l'union des deux régimes contigus) → masse sur les scores
  bruts (un supprimé pèse, jamais choisi ; marqueur exclu) → suppressions → argmax (égalité =
  plus petit id) → confiance exacte (logsumexp des autorisés).
- **Deux régressions de la réécriture « par bornes » ont été attrapées par les tests**
  (`tools/export/test_policy_head.py`, 12/12 verts, gap max 3,5e-05) : (1) le masque
  grammaire n'était plus appliqué aux scores (partition polluée + argmax capable de choisir
  un interdit) ; (2) le segment fermé (deux ts d'affilée) n'excluait plus toute la région ts.
  **Toute divergence de grammaire = diffs massives (3 399) : les 12 tests sont LE garde-fou
  avant tout export.**
- Export : `decode_step_policy` = 335 ops déclarées (`decode_step` : 225 ; delta 110, dont
  52 allocs, 6 getitem, ~52 calcul). Compte d'ops exécutées : à relever par ETDump au bench.
- Validation Mac (`tools/export/validate_policy_loop.py`) : **27/27 fenêtres, 0 différence
  de tokens, gap ln p max 1,68e-06** — sur le .pte par bornes final.
- TS : `WhisperModel.chooseNextToken(token, position, grammarState)` (contrat du bundle
  validé au `load()` — un .pte sans policy est rejeté avec message de ré-export) ;
  `GrammarState.toTensorInput()` ; `TimestampRules.grammarStateFor` (testé token par token
  contre `tools/fixtures/grammar_states_v3.json`, les 27 fenêtres) ; `WhisperTranscriber`
  = boucle + re-coupe aux timestamps + gardes anti-boucle (inchangées). `TimestampsMode`
  vit dans `TimestampRules.ts`. Buffers du pas réutilisés (zéro alloc/token).
- Hors chemin device mais encore présents : `TokenRules`, `ForbiddenTokens`, `TokenScores`,
  `NextTokenZones` — **suppression à proposer après validation Pixel**. Le bench
  teacher-forcing (`WhisperTurboRunner`, DevConsole) continue sur `decode_step` + `TokenRules`
  : s'il doit survivre à la suppression, il garde sa propre copie des règles ou bascule sur
  les processeurs de référence côté Python — à arbitrer avec F.
- Sémantique grammaire HF : **penult forcé True quand moins de deux tokens générés** → un
  seul ts initial = segment FERMÉ, le texte suit. TS et export d'accord — ne pas « corriger ».

### Bench device Pixel (en cours)

- Le state program du téléphone doit être le **régénéré du 16/11 soir** (avec policy) —
  l'ancien est refusé par `WhisperModel` au load. Le JS du téléphone doit être rebuilt
  (il appelle maintenant `decode_step_policy`).
- Protocole : `docs/protocole-bench-device.md` (batterie < 30,0 °C, `thermalservice`
  début/fin, VmHWM/VmRSS/Threads via `run-as ... sh -c` avec `pidof`, signature de throttle
  = encode première vs dernière fenêtre). Procédure run : `docs/bench-turbo-3-4.md` §A.
- Critères de validation : vs run du matin (16/11), quelques **diffs isolés tolérés**
  (règles en simple précision dans le graphe vs double en JS — lister fenêtre, position, les
  deux tokens, écart de score) ; **une divergence en cascade = échec**. Vs référence Mac :
  WER par fenêtre au niveau du matin (2,77 % en moyenne). RTF vs 1,29. Temps d'un pas réparti
  calcul natif / reste. Profil par opération (ETDump) pour confirmer que les ops portables
  ajoutées coûtent ~1 ms.
- Bench DevConsole : carte « Whisper free decode bench (T1) » →
  `WhisperFreeDecodeBenchmark` → archive `free_decode_v3_results.json` à côté des fenêtres
  (`Documents/podcast_windows_v3/`). Processus frais exigé (force-stop + relaunch).
- Scorer : `tools/bench/score_free_decode_v3.py` (WER device vs Mac par fenêtre, w01 hors
  agrégat ; self-test = WER 0 sur la référence). Référence : `fixtures-local/mac_reference_v3.json`
  (w16 seule coupe : ratio 5,33 à 25,8 s, « Oui, oui, » gardé, confiance 0,2).

### Contrat ASR (à jour)

- `AsrEngine` : la langue est **toujours imposée** (`AsrTranscribeOptions.language`) — plus de
  liste de candidates, plus de mode libre (ce qui a disqualifié Parakeet).
- `AsrTranscribeReport(nbEncodes, nbDecodeSteps, nbGeneratedTokens, isTruncated, nbLoopBreaks,
  loopBreakMs, encodeMs, decodeMs, wallMs)` ; `AsrTranscription(segments, languageTag, tokenIds,
  report)`. `ParakeetEngine` mappe mel+encoder → encodeMs, decoder → decodeMs.
- `SpeechSegment extends TimedText` + `confidence` = exp(moyenne des log-probs des tokens du
  segment — désormais lues dans le graphe), ou `WhisperTranscriber.LOOP_BREAK_CONFIDENCE`
  (0,2) sur le segment d'une boucle coupée.
- Garde anti-boucle : unique critère ratio tokens-distincts > 5 sur 32 tokens roulants ;
  coupe à l'occurrence unique du pattern (`cutRepeatedPattern`) ; `loopBreakMs` = temps du
  dernier timestamp. Garde bloc supprimée (les reprises sont des données cliniques).
- Identité en propriété d'instance (`AsrEngineIdentity`). À terme l'identité vient de
  l'artefact téléchargé (TODO M2).

### Frontière DevConsole / production

- Le bench **mesure** le code de production (direction bench → production) ; la production ne
  dépend jamais de DevConsole. Règle testée : `tests/Architecture/DevConsoleBoundary.test.ts`
  (aucun import DevConsole hors `src/DevConsole/`).
- `WhisperBenchEngineFactory` = **câblage de bench** (assets poussés à la main dans Documents,
  identité en dur `whisper-large-v3-turbo-int8` / `8da8w-v2`). La construction de production
  viendra du catalogue + HardwareGuard (T2) — ne pas la créer avant.

### Données & langue

- `Therapist.defaultLanguageTag` (défaut `fr` pour l'existant), `Encounter.languageTag`
  (défaut = langue du thérapeute), onboarding à un seul choix de langue,
  `EncounterRepository.changeLanguage` → true = retranscription requise (confirmation
  utilisateur ; changement libre avant traitement). Pas d'appelant UI — lot séparé à proposer.
- `retry_count` → `nbRetries` : nouvelle colonne, l'ancienne valeur n'est pas reprise, pas de
  migration (note TODO §2).

### Reste (ordre)

1. **Bench Pixel en cours** (option C) : push state program, rebuild app, protocole
   thermique, run 27 fenêtres, scoring, ETDump → rapport.
2. Après validation Pixel : suppression de `TokenRules` / `ForbiddenTokens` / `TokenScores` /
  `NextTokenZones` du production (sort du bench teacher-forcing à arbitrer).
3. WER contre la référence continue (144 phrases, attendues de F.) — les vieux WER 18,9/18,2 %
   ont été mesurés sur l'ancienne découpe, ils seront remplacés.
4. P6 : worklet (plan validé en structure) — **P6.0 fait (arbitrage : option C puis A1, pas de fork), P6.1 (worklet ping) à faire** ; mesure B (regroupement d'ops) dans le même ré-export que l'option C si possible.
5. T2 : catalogue + HardwareGuard (construction de production des engines, repli small,
   seuil RAM). T3 : bascule pipeline sur le contrat. T4 : retrait Parakeet.

### Pièges actifs

- **WhisperTokenizer décode l'UTF-8 à la main** (pas de TextDecoder ni Buffer garantis sur
  Hermes). À trancher sur device au prochain run : logger `typeof TextDecoder` — si présent,
  swap de 2 lignes et le golden HF revalide. Limite : le golden n'exerce que du 2-bytes, les
  chemins 3/4 bytes restent non prouvés par test.
- `import type` sur une classe utilisée en **valeur** = `ReferenceError` runtime, souvent avalé
  par un `catch`. Vérifier chaque import.
- **jest-expo/Babel ne typecheck pas** : « vert » = `tsc --noEmit` **et** jest (`pnpm check`).
- Les erreurs du bridge crypto ne sont pas `instanceof Error` du royaume JS : classer sur le
  message (`CryptoEngine.isAuthenticationFailure`).
- Avant de créer ou réécrire un fichier : recherche complète d'abord (un `find_path` a raté un
  fichier qui a été écrasé ; récupéré via git).
- `edit_file` peut avaler un token voisin sur un remplacement multi-lignes : relire la zone.
- Sélections périmées : toujours relire le fichier réel avant d'éditer (F. retravaille hors
  thread).
- `git add -A` interdit : add ciblé fichier par fichier quand F. travaille en parallèle.
- `CACHE_LENGTH` réel = 228 ; les fixtures TS de tests utilisent 256 — ne pas confondre.
- Réutiliser `whisper_decode.apply_logit_processors` et `load_runtime`, jamais
  `decode_window` (HF seek multi-segments) ni `center_pad` (la boucle TS est single-pass à
  padding queue).
- Scripts de mesure : garder la comparaison explicite du ratio (`ratio is not None` a produit
  25/27 déclenchements fantômes).
- **Argent MCP indisponible dans certaines sessions** : pilotage device par adb direct
  (`screencap` + `input tap` pour la DevConsole).
- **Secrets de dev — emplacements (jamais leurs valeurs)** : le mot de passe maître du coffre
  de test = secret Argent `ARGENT_SECRET_DEV_UNLOCK` (créé à l'onboarding du 16/11, à saisir
  via Argent ou un script sans écho) ; le **code de récupération** du coffre de test figure
  dans le **rapport du 16/11** (chat, session du run device — re-demander à F. s'il est
  introuvable). `.agents/secrets.env` (git-ignoré, jamais commité) ne contient que `HF_TOKEN`.
- `tail_lines`/`head_lines` sont des paramètres JSON du tool terminal, jamais dans la
  commande ; interdits : `$VAR`, `$(…)`, backticks, pipes de troncature.

## Historique (peut être obsolète — journal daté, ne pas s'y fier)

### 15/11/2026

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
  - **Boucle cassée** : la répétition est coupée du texte (une occurrence du bloc conservé) et le
    segment concerné porte `WhisperTranscriber.LOOP_BREAK_CONFIDENCE` (0,2). `WhisperRun` : le
    transcriber compte ses pas (priming + queue), le cap mémoire (`isTruncated`) et les gardes de
    boucle (`nbLoopBreaks`) ; `transcribe()` retourne le run.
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

### 14/11/2026

#### Turbo Whisper (M1)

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

#### Plan T1–T4 validé (14/11) — intégration turbo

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

#### Contrats prêts côté pipeline (déjà en place — au 14/11)

- **`AsrEngine` (étape 1 livrée 14/11)** — contrat moteur dans `src/InferenceModel/Asr/` (1 classe par
  fichier) : interface `AsrEngine` + dataclasses `AsrEngineIdentity`, `AsrEngineCapabilities` (identité
  en instance — **fin des statiques** côté pipeline), `AsrTranscribeOptions`, `AsrTranscribeDiagnostics`,
  `AsrTranscription`.
- **`SpeechSegment extends DatedText`** (ex-`AsrSegment` ; + `confidence`, ctor public — la factory
  redéfinie casse le static side TS2417) ; **`DatedText` déménagé** vers `src/InferenceModel/Asr/`
  (ctor public), ré-exporté par le barrel Pipeline.
- **Principe dataclass (décision 14/11)** : `static create` **uniquement** quand il valide un invariant
  (ctor private alors) ; sans validation, ctor public direct.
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
- `TimedText` ({ startMs, endMs, text }) = contrat générique « texte daté » : ce que T1 produit
  (les segments datés de Whisper), et ce que la diarization découplée consomme déjà
  (`EncounterDiarizer.attributeSpeakers(TimedText[], path, voiceReference) → AttributedTimedText[]`).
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
  2. ✅ **étape 2 — fait (14/11)** : ids lus depuis `generation_config.json` + `added_tokens.json`
     (Zod → `AsrException`, tags de langue normalisés `<|fr|>` → `fr`, `transcribePrompt(languageTag)`),
     processeurs paramétrés (plus aucun id en dur), `WhisperDecodeMode` enum (remplace l'union de strings),
     **WhisperTokenizer** BPE byte-level (alphabet GPT-2, UTF-8 décodé à la main — pas de TextDecoder
     sur Hermes, skip des added tokens). **Golden HF : 40 cas (2 modes × 20 fenêtres) générés par
     WhisperTokenizerFast dans `tests/InferenceModel/Asr/fixtures/whisper_decode_golden.json` —
     concordance byte-for-byte**. Bench : runner reçoit les processors injectés, modes enum,
     liste de suppression = celle du fixture (replay exact) ; ids turbo inline
     UNE fois dans `WhisperTurboRunnerFactory` (étape 4 les lit du bundle) ;
  3. ✅ **étape 3 — faite (14/11)** : renommage par rôle métier (validé par F.) —
     `WhisperTranscriber` (ex-FreeDecoder, `transcribe(audio, langue)`), `WhisperModel`
     (ex-TurboPrograms, format vérifié en méthode privée), buffers du pas réutilisés entre les pas,
     `WhisperTextDecoder`, `WhisperModelSettings`, `WordChoiceRules` + `TimestampRules` +
     `ForbiddenTokens` + `TokenScores`, enum `TimestampsMode` (valeurs JSON inchangées) ;
     `WhisperSegment` supprimé → `TimedText`. Boucles : bloc de tokens répété + ratio de
     compression Whisper ; l'ancienne garde « même token ×12 » subsumée et supprimée.
     **Glossaire français : `docs/glossaire-asr.md`** (décision : phrases FR dans le glossaire,
     commentaires de code en anglais — règle AGENTS.md préservée) ;
  4. **WhisperEngine** selon le contrat (langue imposée obligatoire) ;
  5. catalogue + HardwareGuard, repli sur small.
  Puis seulement : concordance Mac et WER device sur les 144 phrases.
- Découpe : `AudioCutterPolicy.forAsr(maxRunMs)` — la fenêtre d'entrée gelée du modèle actif est la
  seule propriété ASR de la politique (Parakeet = 28 000 ms, turbo exposera 30 000).

#### État du dépôt (14/11, fin d'après-midi — après renames finaux hors thread)

- **Lot hors thread de F. (commité avec son accord implicite de vérification, `6920e26`)** : noms
  finaux appliqués — `TokenRules` (ex-WordChoiceRules), `NextTokenStep` (ex-NextWordBuffers),
  `TokenScores` (classe du pas, `pickBest()` dedans), `TimedText` (ex-DatedText, Transcript/),
  `AttributedTimedText`, `AsrEngineProfile` (ex-Capabilities), `AsrTranscribeReport`
  (ex-Diagnostics), `FixedLengthBuffer` côté ExecuTorch. Vocabulaire de référence appliqué :
  `memorizeAudio` (= fill_cross_kv), `scoreNextTokens` (= decode_step), `pickBest` (= argmax),
  plus de « logits » dans les identifiants (réservé aux correspondances/noms .pte).
- **Fix masque séparé (`d96ca2d`)** : purge des positions actives entre deux fenêtres dans
  `NextTokenStep.prepare` + test de non-régression deux-fenêtres (prouvé échouant sans le fix).
  **Bug d'alignement corrigé au même passage** : `blockRepeats` balaye le bloc
  (`offset < blockLength`), pas le total requis.
- **Correspondances code ↔ .pte** : lignes sur chaque méthode renommée + table dans
  `docs/glossaire-asr.md` (`9db4f75`). Bench : identifiants scores (plus de logits).
- Suite complète verte à date : 134 suites / 1095 tests + tsc 0 erreur.
- `Asr/` réorganisé : `Engine/` (dataclasses du contrat), `Transcript/` (TimedText, SpeechSegment),
  `Parakeet/` (adaptateur + famille TDT), `Whisper/`, racine = `AsrEngine` + barrel.
- Langue imposée : `Therapist.defaultLanguageTag` (défaut fr), `Encounter.languageTag`,
  onboarding à choix unique, `EncounterRepository.changeLanguage` (booléen de relance, 3 tests).
  **Pas d'appelant UI** — écran détail + confirmation + runner prod = lot séparé à proposer.
- 1079 → 1072 tests : −11 = doublon `tests/Security/VaultGate.test.ts` (jamais commité,
  non récupérable), +4 = tests langue ; lot langue ne supprimait rien.
- `docs/handoff-decoupage-v3.md` § 6 : journal daté de la découpe v3 et de la diarization.
