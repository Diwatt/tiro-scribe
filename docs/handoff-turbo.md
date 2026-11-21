# Handoff — Turbo Whisper et pipeline de transcription (mémoire de secours)

> Mémoire de secours : l'outil agentmemory est indisponible dans certaines sessions.
> Mettre à jour ce fichier à chaque fin d'étape. Complément de `docs/handoff-decoupage-v3.md`
> (découpe v3) et de `TODO.md` M1 (état turbo détaillé et daté).
>
> **Structure : « État actuel » en tête, seule section à faire foi. Tout ce qui suit
> est un journal daté, marqué « historique » — peut être obsolète, ne pas s'y fier.**

## État actuel (au 18/11) — seule section à faire foi

### Cap (18/11 soir)

**Changement de rythme demandé par F. : on arrête les benchs, on conçoit le pipeline.**
**Objectif affirmé : transcrire pendant la séance, pas une option** — ASR démarré
pendant l'enregistrement (plan de fenêtres progressif, régime doux pendant la séance
dès que le critère d'écriture intacte est validé), entre deux séances ensuite ; la nuit
est le pire cas. Architecture visée : **direct léger** (VAD + prosodie + carte des
phrases pendant l'enregistrement) / **différé lourd** (ASR reprenable par fenêtre,
ordonnanceur à budget dosé par pauses — duty cycle).

**Faits de conception gelés (18/11)** : encodeur = rafale courte **limitée par le
calcul** (8,5 s froid → 13,7 s chaud, ×2 plus lent à 1 thread) ; décodeur = effort long
**limité par la mémoire** (pas 64 → 67-71 ms de 4 à 1 thread : le nombre de threads ne
change presque rien) ; déchiffrement négligeable (0,25-0,3 %) ; remplissage ≈
**−19 %** de temps total (L2, seuil de traversée 2 s) ; **resize du threadpool interdit
en production** (×2/×3 corrompent l'encodeur en silence ; le RTF ×2 0,922 est invalide,
à ne jamais citer). **Décisions gelées** : pas de `ThreadpoolControl` en production —
le pool reste à sa taille d'origine, la régulation se fait par **pauses entre unités de
travail** ; le patch threads et l'instrumentation de capture sont **archivés** sur la
branche `archive/bench-threadpool` (jamais fusionnée ni poussée). **Pas de nouveau run
device** pour ce livrable.

**Où part le temps** (source `fixtures-local/free_decode_v3_results_lotsplit2.json`,
27 fenêtres) : audio 622 s, total 669 s (**RTF 1,075**) ; encodeur 326 s (**49 %**),
décodage 332 s. Encodeur fenêtre 1 = 8,5 s puis ~13,7 s à partir de w13 (chauffe
~+60 %) ; pas natif ~48 → ~68 ms. Remplissage moyen des fenêtres 77 % (w11 :
5,3 s d'audio pour 11 s d'encodeur) ; tokens horodatage 444/3 850. Le split du
lot 0 ne couvre que le décodage.

### Production actuelle

- `decode_step` + `NextTokenRules.decideNextToken` en une passe (TS). Option C retirée :
  export strip (`932df86`), code revert (`1ab7494`).
- `.pte` state actif : `turbo_state_xnnpack_8da8w-v2.pte` — 440 042 728 octets, MD5
  `37d61394491643ce9610ce7648c2f29b` (no-policy, re-export 17/11, identique au
  `turbo_state_nopolicy.bak` du Pixel, restauré comme state actif ; validation Mac
  27/27 fenêtres, 0 diff de tokens, ln p bit-identiques —
  `fixtures-local/state_nopolicy_validation.json`). Repli archivé sur le Mac, hors
  dépôt : `turbo_state_xnnpack_8da8w-v2_ingraph.pte` (440 867 560 octets, MD5
  `42760c80677ccd70d5082e4f9dc0ac54`). Encodeur : `turbo_encode_xnnpack_8da8w-v2.pte`.

### Programme en cours (ordre strict)

**Livrable 1 — VALIDÉ par F. (avec les trois retouches), commité `299a7b5`, § 7.1
migrations versionnées ajouté à la relecture du lot (a)** : `docs/plan-pipeline-live-differe.md`.
11 sections : faits mesurés + décisions gelées + objectif « ASR pendant la séance » ; graphe
7 étapes persistées (windowing **progressif**) ; même code direct/différé ; modes
live/background/onCharge/now + 3 profils ; ordonnanceur à budget dosé par pauses ; cycle de vie
du modèle (2,7 Go / ~3 s) ; QueueItem par (séance, étape) ; invalidation par version de modèle
(calculée depuis le graphe + remontée conditionnelle des ancêtres sans sortie) ; ordonnanceur
maison + 3 réveils sourcés ; GPU iOS 26 → accélérateur au premier plan seulement sur iPhone ;
remplissage derrière réglage ; lots ci-dessous.

1. **(a) Socle — TERMINÉ (18/11 nuit, commits `7351f6f` `75884b9` `5614bd9`
   `08c49e2`, go de F. après son test de migration)** : entités étapes (`StepKey`
   record→vad→prosody→windowing→asr→diarize→speakers ; `SpokenPhrase`, `AsrWindow` ;
   `QueueItem` colonnes en texte — le CHECK de `p.enum` figerait la liste), pipeline
   agnostique (`Step` auto-décrit, `StepGraph` validé au démarrage, scheduler et file sans
   nom d'étape — `StepGraphNeutrality` l'interdit), reprise par curseur (checkpoint par
   fenêtre dans un seul Unit of Work), **migration versionnée** (PRAGMA `user_version`,
   `SchemaMigrator`, migration 1 = purge des items pré-pipeline — le sync additif seul
   échouait sur l'index unique avec les lignes pré-pipeline), **backfill des séances déjà
   transcrites** (items `Completed` via `isCoveredByExistingTranscription`, jamais retranscrites au
   backfill ; retranscription uniquement par invalidation, qui remonte les ancêtres sans
   sortie via `hasOutput`), `RecordingSampleReader` (lecture séquentielle extraite
   d'AsrStep), démo DevConsole (`PipelineRunner`). `pnpm check` vert : **1189 passés /
   6 ignorés**. Détails et bilan : `next.md` (working tree).
2. **(b) Dosage par pauses et modes d'exécution — PROCHAIN LOT** (plan de conception
   demandé à l'agent avant tout code) — signaux du téléphone, régimes.
   Fini quand : température sous seuil, UI fluide, enregistrement intact (aucun trou,
   aucun retard d'écriture), débit mesuré par régime.
3. **(c) Réveils en arrière-plan** — expo-background-task (à ajouter, SDK 58) +
   service premier plan Android (+ BGContinuedProcessingTask « now », iOS 26).
4. **(d) Worklet P6** — l'interface ne gèle pas quand le travail tourne ; suivi
   VmRSS/VmHWM pendant tout le lot.
5. **(e) Direct** — VAD + carte des phrases pendant l'enregistrement (dual stream,
   file bornée, trous marqués).
6. **(f) Remplissage des fenêtres** — derrière réglage, désactivé tant que le WER
   n'est pas validé sur la référence continue (144 phrases, attendue de F.).
7. **(g) Prosodie** — après le choix du modèle de hauteur (CREPE remis en cause,
   SwiftF0 évalué).
8. **(h) Accélérations, une par une**, sans changer la structure du pipeline, chacune
   avec **0 diff de tokens sur les 27 fenêtres** (protocole thermique) : **V3** module
   C++ du choix du token (branche ci-dessous, ~9 %, risque faible) ; **L3** encodeur
   accélérateur (Vulkan Android / CoreML iOS — faisabilité d'abord ; le modèle d'étape
   porte plusieurs implémentations cpu/accélérateur choisies selon le mode et le
   contexte) ; le remplissage (lot f) compte aussi.

**Abandonnés (18/11 soir), remplacés par le dosage par pauses** — mesures conservées
en historique (section 18/11) : le diagnostic du bug ×2 (seuls ×1 et ×4 sûrs, mécanisme
non fermé) et le
run « mixte » P2 complet (la porte reste validée : capture 2 fenêtres, 0 diff,
bit-à-bit). Le patch ThreadpoolControl et l'instrumentation de capture sont **archivés**
sur `archive/bench-threadpool` (`97618d5`, 18 fichiers — patch, BenchThreadpool /
BenchCapture / BenchMixedMode + tests, hooks TEMP, cartes mixed, benchmark à gate de
capture ; jamais fusionnée ni poussée). **L3 est en pause**, reprise dans le lot (h).

Ensuite : T2 (catalogue + HardwareGuard), T3 (bascule pipeline), T4 (retrait
Parakeet) — déjà cadrés.
- Branche archive : `archive/next-token-picker`, commit `06ad6df` (22 fichiers),
  non fusionnée, non poussée ; état à l'archivage : 15/15 vecteurs oracle (écarts
  de confiance 1e-9..1e-14), jamais montée sur le téléphone. À reprendre si :
  téléphone d'entrée de gamme trop lent, ou besoin d'un résultat rapide après la
  séance.
- **VmHWM 2,6–2,7 Go = chiffre de surveillance n° 1** pour les téléphones
  d'entrée de gamme, avant toute question de vitesse ; à suivre par relevé
  périodique de VmRSS pendant P6.
- En attente externe : la référence continue (144 phrases) de F. pour le WER différé
  (les vieux WER 18,9/18,2 % viennent de l'ancienne découpe, à remplacer) — et pour
  réactiver le remplissage (lot f).

### Exclusions (17/11 soir)

- Aucun changement de quantification (ni 8da4w ni int4). Pas d'adoption de
  l'export amont.

### Exigences branchement direct (17/11 soir) — à intégrer au livrable 1

- **Dual stream (§2 architecture)** : VAD + prosodie lisent le tampon PCM **avant**
  chiffrement ; file bornée, l'écriture chiffrée n'attend **jamais** l'analyse — en
  retard : sauter ou marquer le trou, rattrapage différé.
- **Compteur d'échantillons unique** depuis le début de l'enregistrement = référence
  carte des phrases + prosodie ; doit correspondre exactement à ce que relit
  `openDecryptedStream`. Test exigé quand le branchement existera : VAD direct vs VAD
  relu depuis le fichier → même carte.
- **Stockage** : carte des phrases + VoiceFrames uniquement en SQLCipher, rattachés à
  l'uuid du fichier (l'uuid existe : en-tête format v2). Jamais en clair sur disque.
- **Crash** : carte partielle, fichier marqué interrupted — le mode recovery v2 existe
  déjà (`DecryptedChunk.recovery: 'clean' | 'interrupted'`, P1 livré 08/11) ; le
  différé recalcule seulement la partie manquante (reprend au compteur de la carte).
- **Décision F.** : audio COMPLET chiffré, silences compris — jamais de chiffrement
  après le VAD (une erreur VAD deviendrait irréversible, cf. les 11 % perdus de
  l'ancienne découpe ; les pauses sont des données cliniques). À documenter dans L1.
- **decryptMs** : déjà tracké (`PipelineTimings`, affiché carte EncounterTranscribe)
  MAIS le bench free decode lit des wav clairs (`AudioSegmentExtractor.readFullPcm`)
  → la mesure « decryptMs sur le run 27 fenêtres, rapporté au temps total » demande un
  préambule pull chiffré dans le bench (à brancher au même go que l'instrumentation
  threads). Lecteur séquentiel conservé si négligeable ; pas d'accès direct par bloc
  sans mesure justificative.
- **Diarisation (analyse 17/11, validée)** : la carte des phrases seule ne suffit PAS —
  garder la découpe courte ≤ 5 s **dérivée de la carte** (sous-découpe à l'énergie
  intra-phrase, sans refaire le VAD). Raisons : `AudioCutterPolicy.forDiarization`
  (max 5 s / min 1,5 s) existe pour éviter les empreintes à voix mixte (JSDoc
  `EncounterDiarizer`) ; CAM++ fenêtre en interne mais moyenne les fenêtres → une
  phrase de 30 s dilue la similarité ; `MATCH_THRESHOLD 0,4` est calibré sur la
  granularité courte — changer la granularité sans re-calibrer est risqué.

### Contrat ASR (à jour)

- `AsrEngine` : la langue est **toujours imposée** (`AsrTranscriptionOptions.language`) — plus de
  liste de candidates, plus de mode libre (ce qui a disqualifié Parakeet).
- `AsrTranscriptionReport(nbEncodes, nbDecodeSteps, nbGeneratedTokens, isTruncated, nbLoopBreaks,
  loopBreakMs, encodeMs, decodeMs, wallMs)` ; `AsrTranscription(segments, languageTag, tokenIds,
  report)`. `ParakeetEngine` mappe mel+encoder → encodeMs, decoder → decodeMs.
- `SpeechSegment extends TimedText` + `confidence` = exp(moyenne des log-probs des tokens du
  segment — lues en TS par `NextTokenRules`, une passe), ou `WhisperTranscriber.LOOP_BREAK_CONFIDENCE`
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

### Dépôt

- Branche `sauvegarde/pipeline-asr-v3`, HEAD `08c49e2`. **Lot (a) socle pipeline
  commité (18/11 nuit, go de F., 4 commits)** : `7351f6f` (feat pipeline : entités
  étapes + schéma texte et migration versionnée), `75884b9` (feat pipeline :
  étapes auto-décrites), `5614bd9` (feat pipeline : ordonnanceur et file
  agnostiques), `08c49e2` (feat dev : démo pipeline dans la DevConsole). Le test
  de migration demandé par F. a bloqué le sync nu : l'ajout de `step` en défaut
  faisait des doublons sur l'index unique (`UNIQUE constraint
  encounter_id_uuid+step`) → migration 1 = purge versionnée avant `schema.update()`.
  Commits du 18/11 (soir) : `299a7b5` (docs : plan du pipeline live/différé),
  `f211101` (docs : protocole bench + handoff), `f8ec79b` (feat bench : simulation
  L2), `8184a6f` (feat bench : doctor cool + mem), `3024e4d` (feat bench : sonde
  decrypt mesurée sur le run free decode), `981ce97` (feat bench : émetteur
  standard bench-metrics-v1), `88e4802` (feat bench : comparateur numpy de dumps
  tenseurs), `6fef315` (feat bench : le scorer émet bench-metrics-v1), `2cf28f6`
  (chore bench : duckdb figé + recettes SQL), `63defe6` (docs : règle des
  artefacts bench dans AGENTS.md). Commits du 18/11 (jour) : `d009c7f` (feat dev :
  doctor device — `pnpm dev <sub>`), `ca9aed0` (docs handoff : outillage device),
  `ecc2034` (docs : règles device — doctor pnpm dev + fiabilisation MCP Argent).
  Commits du jour (17/11) : `1ab7494` (fix asr : politique du pas revenue en TS
  — decode_step seul), `932df86` (build export : retrait de la politique
  in-graph du script), `b48274b` (docs : handoff verdict lot 0), `1da885f`
  (test asr : contrat v2 vérifié au chargement), `3069832` (docs : handoff
  refondu + comparaison amont close, versionné), `8c7e332` (chore : règle amont
  avant export, note unlock, venv optimum, deps de scoring — les 4 fichiers
  validés par F. après lecture des diffs). Avant le jour : `1c99ec9` (option C),
  `2635fd2` (versionnement tools), `600f243` (fix export PolicyHead par bornes),
  `b016cf2`, `fa4de56`, `08498f2`, `69a8004`, `78f9e81`, `331f47e`.
- **Branche archive `archive/bench-threadpool` (`97618d5`, commit unique, non fusionnée,
  non poussée, 18 fichiers)** : le patch ThreadpoolControl (expose dans l'app un resize
  capable de corrompre la transcription en silence), `BenchThreadpool`, `BenchCapture`,
  `BenchMixedMode` + leurs tests, les hooks TEMP (`WhisperModel.ts`, `WhisperTranscriber.ts`,
  barrel, benchmark à gate de capture), les cartes « mixed » (`WhisperFreeDecodeCard.tsx`,
  `AudioScreen.tsx`) et les Data à champs threadpool/mixed. La sonde decrypt y est incluse
  pour la cohérence des imports de l'archive ; elle revient sur la principale avec son
  commit. À ne pas reprendre sans rediscuter le verdict ×2/×3 (corruption silencieuse).
- Worktree — **ne jamais stager** : fichiers confirmés par F. uniquement —
  `biome.json`, `pnpm-lock.yaml`, `skills-lock.json`,
  `.agents/**`, `src/DevConsole/Ingest/AudioSegmentExtractor.ts`,
  `src/DevConsole/Ingest/PcmDecoder.ts`, `src/Service/VoiceCalibrationRecorder.ts`.
  `package.json` en sort le 18/11 : commité avec go explicite de F. (bump argent
  0.33.0 + entrée `pnpm dev` du doctor).
  Règle (17/11) : cette liste ne contient que des fichiers que F. a confirmés ; tout
  fichier modifié d'origine non confirmée se signale explicitement, jamais rangé ici.
- **Fichiers modifiés par l'agent sur demandes explicites de F., validés après
  lecture des diffs et commités (`8c7e332`)** : `AGENTS.md` (règle « upstream
  inventory before any export », demande 17/11) ; `TODO.md` (ligne bug unlock
  non classé, demande 16/11) ; `.gitignore` (+ `tools/.venv-optimum/`,
  comparaison amont 17/11) ; `tools/requirements.txt` (chemin venv →
  `tools/.venv`, demande 17/11 matin ; + num2words/docopt = omissions du commit
  `2635fd2`, requises par `tools/bench/text_normalization.py` versionné au même
  commit). **Aucune version de la chaîne d'export n'a changé** : torch 2.14.1 /
  torchao 0.18.0 / executorch 1.4.1 / numpy 2.5.4 / soundfile 0.14.0 /
  sentencepiece 0.2.2 / onnxruntime 1.31.1 — venv créé le 16/11 21:55, le .pte
  actif (MD5 `37d61394…`, produit le 17/11 13:46) a tourné avec ces
  versions-là ; num2words/docopt ne participent pas à l'export (scoring WER
  uniquement).
- **Non commités sur la principale (working tree)** : `next.md` (bilan de travail
  du lot (a), se met à jour à chaque passe) ; chantier naming ast-grep à commiter
  séparément à la décision de F. — `package.json`/`pnpm-workspace.yaml` (scripts
  `naming:check`/`naming:test`), `sgconfig.yml`, `rules/`, `rules-tests/`,
  `tests/Architecture/NamingStyle.test.ts` ; `AGENTS.md` (règle bench DuckDB
  renforcée) + `TODO.md` (bug reset coffre 18/11) — chore en attente du coup
  d'œil final de F. ; `biome.json`, `pnpm-lock.yaml`, `skills-lock.json`,
  `.agents/**`, `AudioSegmentExtractor.ts`, `PcmDecoder.ts`,
  `VoiceCalibrationRecorder.ts` (travail de F., jamais stager).
- `tools/` versionné (export, bench, fixtures ; `requirements.txt` figé ; `tools/.venv` créé,
  `__pycache__/` et `tools/.venv/` ignorés). Les artefacts lourds restent dans `fixtures-local/`.
- Vert = `pnpm check` (tsc + jest) : **1189 passés / 6 ignorés** (18/11 nuit,
  après le lot (a) socle + migrations + backfill des séances transcrites) ; chiffres antérieurs :
  1136/6 après l'archivage du lot threadpool, 1147/6 avec le lot complet,
  1132/6 à `1da885f`.
- Outillage device (18/11) : doctor **`pnpm dev <sub>`** (`scripts/DeviceDoctor.ts`
  + `AdbTarget.ts` — report/mem/thermal/pool/card/pull ; interaction device
  déléguée aux tools Argent MCP). Cause racine des pertes MCP répétées :
  auto-shutdown **30 min** du démon on-demand d'`argent mcp`. Fiabilisé :
  démon permanent launchd `dev.argent.toolserver` (127.0.0.1:3001, idle 0,
  KeepAlive, sans auth, localhost) + `argent link` persisté +
  `.zed/settings.json` en chemins absolus (`.zed/` hors git). Arrêt réel :
  `launchctl unload ~/Library/LaunchAgents/dev.argent.toolserver.plist`
  (`server stop` seul est annulé par KeepAlive). scrcpy 5.0.1 installé (brew).
- Étape émulateur fonctionnelle (18/11, aucun chiffre d'émulateur = mesure de
  vitesse) : mécanisme ThreadpoolControl validé — diagnostic dladdr dans
  l'archive du bench : **un seul fournisseur** (`libexecutorch.so`, même APK)
  pour get et set ; resize 4→1 effective au pas suivant, sans recharger le
  modèle ; **0 diff de tokens** auto/×1 (fenêtres 1-2, manifest device réduit) ;
  préambule decrypt sans erreur. Verdict : pas de double singleton, le
  branchement est le bon. Bug trouvé au passage : reset du coffre en échec sur
  état orphelin (cf. TODO). Archives : `.tmp-bench/emu_auto_results.json` /
  `emu_x1_results.json` (hors git).
- agentmemory de nouveau opérationnel (18/11) : 3 entrées écrites (handoff
  outillage, gotcha MCP 30 min, decision scope doctor). Ce fichier reste la
  source de vérité détaillée.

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
- **DevConsole : 5 taps sur « About » pour l'ouvrir** (`SettingsScreen.requiredTaps = 5`) —
  les taps « avalés » du 18/11 étaient en réalité le compteur, aucun tap perdu.
- **Pendant un run bench, l'UI reste figée** (« Status: loading whisper engine ») :
  attendre par polls le texte « done », jamais `await-screen-idle` (écran figé =
  « stable ») ; progression réelle via `adb shell "logcat -d -t N | grep decode_step"`.
- **Plateau thermique USB ~31 °C** : charge 900 mA empêche de passer sous 30 °C ;
  `pnpm dev cool` sort au plateau après 15 min avec un message explicite.
- **Resize du threadpool archivé (`archive/bench-threadpool`) : ne jamais le
  réintroduire sans rediscuter la corruption ×2/×3** — l'encodeur produit des sorties
  fausses en silence (cosinus 0,007, ×3 = NaN), cf. historique 18/11.
- L'app se verrouille après inactivité + toast `Cipher.final` brut (bug connu, lot UX
  séparé) ; coords de tap à vérifier par screenshot (captures ~693×1552, device
  1080×2424, facteur ~1,56). `adb reverse tcp:8081 tcp:8081` après chaque
  reconnexion ; Metro sur 8081. VmHWM pollué si le process a chargé Whisper →
  mesures mémoire propres = processus frais. `generate_mac_reference_v3.py`
  réécrit `mac_reference_v3.json` — ne pas lancer tel quel. Le swipe de fin
  d'enregistrement peut ouvrir la LogBox (`InferenceModelDownloaderException` à la
  clôture d'encounter — anomalie à investiguer, hors périmètre V1).

## Historique (peut être obsolète — journal daté, ne pas s'y fier)

### 18/11/2026 (benchs threadpool, porte P2 et L2 — pistes abandonnées, mesures conservées)

#### Verdict « question threads » (17/11) — mécanisme tranché, branchement confirmé par diagnostic au run

- **Aucune API threads dans RNE/ExecuTorch vendus** : pas de `set_thread_count`
  dans `threadpool.h` (headers RNE) ; seul `_unsafe_reset_threadpool(n)`
  (deprecated) qui DÉTRUIT et recrée le pool (dangling pointer pour tout code qui
  a capturé le handle — donc interdit après le premier chargement).
- **Le levier retenu : `pthreadpool_set_threads_count(pool, n)`** — exportée (`T`)
  par le backend XNNPACK, documentée dans le header pthreadpool vendu : retaille
  un pool EXISTANT sans destruction (sous le max de création, 0 = max). Effet au
  pas suivant, sans recharger le modèle, réversible → régimes doux ×1/×2 et
  retour au plein entre deux fenêtres.
- **Implémentation : résolution par défaut** (appels directs des symboles, comme
  le patch existant pour `get_threadpool`), **pas de dlsym sur le handle du
  backend**.
- L'hypothèse « mauvais singleton » (double singleton backend vs libexecutorch,
  déduite de `nm -D` + DT_SONAME `libexecutorch_jni.so` + ordre DT_NEEDED) est
  **probablement fausse** : les symboles exportés sans `-Bsymbolic` sont
  interposables, une lib antérieure dans l'ordre global peut alimenter aussi les
  références internes du backend — un seul singleton effectif est alors possible.
  Tranché par le diagnostic dladdr au run : **un seul fournisseur**, le
  branchement était le bon.
- `NoThreadPoolGuard` est thread-local et n'affecte pas les
  `pthreadpool_parallelize_*` de XNNPACK ; `UseNThreadsThreadPoolGuard`
  (Meta-internal) absent des headers vendus.
- **Complément 18/11 : le mécanisme fonctionne, mais il n'est pas sûr.** Le
  resize est effectif au pas suivant sans recharger (×1 : threads 4 → 1 dans
  l'archive, temps de pas qui montent), fournisseur dladdr unique
  (`libexecutorch.so`, même APK) — mais **×2 corrompt silencieusement la
  transcription** (résultats V1 ci-dessous). Tant que le bug n'est pas expliqué,
  **aucun régime autre que celui d'origine n'est validé pour la production**,
  ×1 compris (il a peut-être marché par chance).

#### Résultats V1 — 4 régimes threadpool (18/11, Pixel 10a, 27 fenêtres / 621,9 s audio)

Procédure identique entre régimes : processus frais, refroidissement jusqu'au
plateau USB (~31 °C ; le seuil strict < 30 °C du protocole n'est pas atteignable
sous charge 900 mA — écart noté, comparaison inter-régimes équitable),
relevés mémoire/thermiques début et fin, pull des archives.

| | auto (4 thr) | ×1 | ×2 | ×4 |
|---|---|---|---|---|
| RTF global | **1,116** | 1,925 | 0,922 ⚠ | 1,143 |
| WER (26 fen., w01 excl.) | 2,77 % | 2,77 % | invalide | 2,77 % |
| Tokens (3 850 attendus) | identiques | identiques | **corrompus** | identiques |
| VmHWM | 2,74 Go | 2,70 Go | 2,69 Go | 2,74 Go |
| Batterie début→fin | 30,2→38,7 °C | 31,2→37,5 °C | 31,0→37,1 °C | 31,6→39,1 °C |
| Thermal fin | 1 (LIGHT) | 1 (LIGHT) | 0 | 1 (LIGHT) |
| Pas w01→w27 | 64→97 ms | 71→107 ms | 67→104 ms | 64→106 ms |
| Encodeur w01→w27 | 9,1→14,6 s | 18,7→34,1 s | 12,4→19,6 s | 8,9→15,3 s |

- **Deux faits structurants** : (1) le **décodeur est limité par la mémoire** —
  64 ms à 4 threads → 67-71 ms à 1 thread : le nombre de threads ne change
  presque rien au pas ; (2) **l'encodeur est limité par le calcul** — ×2 plus
  lent à 1 thread (18,7 s vs 9,1 s par fenêtre, jusqu'à 34 s chauffé). Le coût
  d'un régime doux est dans l'encodeur, pas dans le decode.
- **🔴 ×2 corrompt silencieusement la transcription : le RTF ×2 (0,922) est
  invalide et ne doit JAMAIS être cité.** 1 013 tokens au lieu de 3 850,
  hallucinations multilingues, EOS immédiat. auto ≡ ×1 ≡ ×4 au token près entre
  eux et contre la baseline 16/11 (`free_decode_v3_results_lotsplit2.json`,
  0 diff), WER 2,77 % = référence exacte.
- decryptMs : 1,6-2,1 s pour 19,9 Mo (0,25-0,3 % du total) → négligeable,
  lecteur séquentiel conservé.
- Projection séance de 50 min : doux ×1 pendant la séance ~26 min d'audio
  traitées (52 % du temps réel) ; normal (4 thr) en pause de 10 min ~9 min
  traitées ; le reste en différé.
- Archives : `.tmp-bench/pixel_{auto,x1,x2,x4}_results.json` (hors git) ;
  scores `fixtures-local/pixel_{auto,x1,x4}_score.json`. doctor `pnpm dev cool
  [°C]` ajouté (attente de refroidissement, timeout 15 min = plateau USB).

#### P2 porte fonctionnelle + L2 (18/11 soir)

- **Porte P2 (mode mixte, capture 2 fenêtres)** : w01 = 89 tokens, w02 = 187 —
  **0 diff** vs ×4 du matin ET vs baseline `free_decode_v3_results_lotsplit2.json`
  (requêtes DuckDB sur manifests) ; encodings w01 **bit-à-bit identiques** à ×4
  (`compare_tensors.py`, maxAbsDiff 0) et scores du premier pas **bit-à-bit
  identiques** (le pas à 1 thread = pas à 4 threads sur ce pas). Timings non
  retenus (environnement hors contrôle, ci-dessous).
- **Fix UI au passage** : le 6e segment « mixed » débordait hors écran (SegmentedButtons
  paper, minWidth par segment) → `minWidth: 60` + label « mixed ».
- **Incident environnement** : le partage de connexion du Mac via le téléphone (hotspot
  actif 35 min) + charge rapide AC ont maintenu la batterie sur un plateau 36,6-37,4 °C
  — aucun run de perf lancé. Constat plus large de F. : « on fait des benchs bancals »
  → check-list environnement ajoutée au protocole (`docs/protocole-bench-device.md`) :
  radio au repos, câble données sans charge rapide pendant l'attente, repos 20 min,
  replug = reverse adb à re-poser, `pnpm dev cool 30` comme verrou de départ. Deux
  trous doctor restants proposés, pas codés : `bench-meta <run-id>` (meta.json auto :
  device, MD5, thermie début/fin) et `-s <serial>` (multi-device).
- **L2 (simulation remplissage)** : `tools/bench/simulate_window_packing.py` — les
  fenêtres v3 sont déjà coupées aux pauses ≥ 500 ms (27 fenêtres, 76,8 % de
  remplissage) : le gain vient de la TRAVERSÉE des pauses en différé. Sweep : 2 s →
  22 fenêtres, 90,8 %, encodeur −34,9 %, run −18,7 % ; 8 s → 21, 96,1 %, −38,3 %.
  Encodeur modélisé par chauffe (interpolation sur l'horloge du run), décodeur
  supposé inchangé. Zéro-perte vérifié. Artefacts : `fixtures-local/bench/l2-packing-*`.

### 17/11/2026 (journal du jour — parties supplantées, garder pour les mesures et les raisons)

- **[OBSOLÈTE — arbitrage clos 17/11 soir : pas d'adoption de l'amont, pas de
  8da4w]** Comparaison export amont (optimum-executorch + SWM, rapport
  `docs/comparaison-export-amont.md`) : contrat amont repasse les encodings à
  chaque pas (cross-attention recalculée par token : 217–221 ms/pas Mac, ~20×
  notre 10,9 ms) ; log-mel hors graphe ; SWM sans turbo, cap 128 tokens.
  **WER amont 45–57 % : non fiable, harnais suspect** — ne pas citer.
  Environnement amont reproductible : venv `tools/.venv-optimum` (ignoré git)
  superposé à `tools/.venv` via `sys.path`, stack exacte torch 2.12.0 /
  executorch 1.3.1 / torchao 0.17.0 / transformers 5.0.0rc1 (`install_dev.py`
  HF) + `FLATC_EXECUTABLE` pointé sur le binaire de 1.4.1 (le wheel 1.3.1 n'en
  embarque pas). Notre executorch 1.4.1 REFUSE l'export amont (torch 2.14 refuse
  la mutation de `cumulative_length`). Scripts scratch `.tmp-bench/` :
  `optimum_export_turbo.py` (fp32 + 8da4w dans `fixtures-local/optimum_export/`),
  `optimum_harness.py`, `optimum_score_text.py`.
- **[OBSOLÈTE — décision du matin supplantée par le verdict lot 0 (TS conservé)]**
  Politique en C++ Nitro (`NextTokenPicker`) puis abandon : le choix du token
  suivant devait sortir du graphe et de TS pour un module Nitro maison (modèle
  `modules/mel-spectrogram/`, appel synchrone par pas, sémantique a′ exacte,
  confiance exacte, zéro allocation). Worklet : Nitro 0.37.2 appelle
  `installWorkletsSupport()` à l'import (index.ts:12), `registerCustomSerializable`
  auprès de react-native-worklets 0.13.1 — HybridObjects capturés dans un worklet
  packés sur le runtime JS et unpackés côté worklet, méthodes sync = JSI direct
  sur le fil appelant ; ArrayBuffer lisible uniquement sur le fil de son runtime →
  toute la boucle devra tourner sur le fil worklet (chantier P6).
- **[OBSOLÈTE — whisper.cpp écarté (17/11 aprèm)]** Comparaison règle par règle de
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
- **[VERDICT OBSOLÈTE — MESURES CONSERVÉES]** Programme 17/11 soir exécuté et
  verdict lot 0 : instrumentation par pas (run 2 à froid 29,6 °C ; run 1 biaisé,
  comptage natif doublé, corrigé puis retiré). Médianes sur 3 904 pas :
  **decode_step natif 68,0 ms (80,9 %) / lecture scores JS 0,0 ms (0,1 %) /
  decideNextToken 16,0 ms (19,0 %)** → gain maximal théorique ≈ 9,3 % du RTF
  total, sous le critère d'arrêt des 10 % → **NextTokenRules reste en TS** (go F.).
  TS conservé → réactivation prévue en V3, critère des 10 % retiré — ne pas
  relire ce verdict comme actuel. Parité 0 diff vs run du 16/11 matin ; WER 2,77 % vs Mac (w01 exclue, 3,26 %
  incluse) ; w16 : 0 coupe device (décision près du seuil). RTF 0,99/1,075 —
  thermique dégradée en fin (encode +64/+99 %, batterie 38,3/38,9 °C, statut
  NONE → LIGHT). VmHWM fin 2,61/2,71 Go. Archives :
  `free_decode_v3_results_lotsplit.json` (v1 biaisée, MD5 `6043adac…`) et
  `_lotsplit2.json` (v2 propre, MD5 `b86e06b6…`). Baseline tokens =
  `free_decode_v3_results_lotsplit2.json` (= run du 16/11 matin).
- **[ARCHIVÉ — branche `archive/next-token-picker`, commit `06ad6df`, 22 fichiers,
  1 143 lignes]** Lot A : cœur C++ en miroir du TS (1 classe par fichier, même
  vocabulaire, zéro fonction libre, zéro constante module) :
  `modules/next-token-picker/cpp/{WhisperModelSettings,TimestampGrammarState,
  ChosenToken}.hpp` (structs), `{AllowedTokenRanges,TimestampRules,
  ForbiddenTokens,NextTokenRules}.{hpp,cpp}` ; confiance exacte logsumexp (pas
  d'approximation candidats — le CONFIDENCE_CUTOFF TS n'existe pas côté C++) ;
  validateLayout au constructeur ; ForbiddenTokens.prepare(nbScores) idempotent.
  Harnais de parité `tests/NextTokenPicker/` (binaire cmake,
  `pnpm run check:native`, build dans `node_modules/.cache/next-token-picker`) ;
  générateur `tools/export/gen_next_token_vectors.py` (oracle =
  `apply_logit_processors`) → `tests/NextTokenPicker/vectors/trap_cases.tkv`
  (15 cas versionnés). 15/15 tokens identiques, écarts de confiance
  1e-9..1e-14. Notes : confiance attendue en float64 (le float32 de la
  référence porte ~3e-4 d'erreur d'accumulation sur les masses plates — les
  tokens restent choisis sur les scores float32 comme en production) ; 220 est
  dans begin-suppress seulement ; en segment fermé TOUTE la région ts est
  masquée. `check:native` débranché de `pnpm check` avec l'archivage.
- **[OBSOLÈTE — option C retirée (revert `1ab7494`, strip `932df86`) ; le .pte
  ingraph reste le repli archivé]** Option C : choix du token dans le graphe.
  Le state avec policy (440 867 560 octets, MD5 `42760c80…`) exposait
  `decode_step_policy` : entrées decode_step + grammar_state i64 [5] (last_is_ts,
  penult_is_ts, last_ts_id ou -1, first_step, timestamps_mode) ; sorties token
  i64 [1] + log-probabilité exacte f32 [1]. Ordre a′ dans le graphe : grammaire
  (masque fusionné where [V]) → masse sur scores bruts (un supprimé pèse, jamais
  choisi ; marqueur exclu) → suppressions → argmax (égalité = plus petit id) →
  confiance exacte (logsumexp des autorisés). Deux régressions « par bornes »
  attrapées par les 12 tests de `tools/export/test_policy_head.py` (masque
  grammaire non appliqué aux scores ; segment fermé n'excluant plus toute la
  région ts) — **toute divergence de grammaire = diffs massives (3 399) : les 12
  tests sont LE garde-fou avant tout export**. Export : 335 ops déclarées
  (delta +110 vs decode_step). Validation Mac
  `tools/export/validate_policy_loop.py` : 27/27, 0 diff de tokens, gap ln p max
  1,68e-06. Sémantique grammaire HF : penult forcé True quand moins de deux
  tokens générés → un seul ts initial = segment FERMÉ — ne pas « corriger ».
- **[OBSOLÈTE — décrit le run option C ; protocole et scorer restent la
  référence, versionnés]** Bench device Pixel (option C, jamais exécuté au
  run complet) : le state du téléphone devait être le régénéré avec policy ;
  critères = diffs isolés tolérés (simple précision graphe vs double JS),
  divergence en cascade = échec ; RTF vs 1,29 ; profil ETDump. Ce qui reste
  actuel : protocole `docs/protocole-bench-device.md`, procédure
  `docs/bench-turbo-3-4.md` §A, carte DevConsole « Whisper free decode bench
  (T1) » → `WhisperFreeDecodeBenchmark` → archive `free_decode_v3_results.json`
  (`Documents/podcast_windows_v3/`), processus frais exigé, scorer
  `tools/bench/score_free_decode_v3.py` (WER device vs Mac par fenêtre, w01 hors
  agrégat ; self-test WER 0), référence `fixtures-local/mac_reference_v3.json`
  (w16 seule coupe : ratio 5,33 à 25,8 s, « Oui, oui, » gardé, confiance 0,2).

### 15/11/2026

- **Commits des passes de renommage (branche `sauvegarde/pipeline-asr-v3`)** : `6920e26` (P1+P2 noms
  finaux), `d96ca2d` (fix masque actif + test non-régression), `9db4f75` (glossaire), `6bb6975`
  (**P3+P4 fusionnés** — la réécriture fichier par fichier rend les deux passes interdépendantes :
  les écrans P3 importent déjà `Screen/Display` et réciproquement ; un seul état compilable.
  Patient, TherapistAccessStatus, Screen/Display/, AppStartup, TherapistAccount, nbRetries ;
  correspondances D+A listées dans le message ; note retry_count en TODO §2 — pas de migration).
- **Étape 4 faite (15/11, commitée après corrections de F.)** :
  - `WhisperEngine` (`Asr/Whisper/WhisperEngine.ts`) — contrat `AsrEngine` : profil d'instance
    (`AsrEngineIdentity` injectée, fin des statiques), langue imposée via `AsrTranscriptionOptions`,
    audio paddé par le moteur (`FixedLengthBuffer.fit`, refus > 30 s), `AsrTranscription` complet.
  - **Confiance mesurée** : `NextTokenScores.logProbabilityOf` (ln softmax du token choisi après
    application des règles) ; un segment porte exp(moyenne des log-probabilités de ses tokens) —
    base du marquage « incertain », plus jamais 1 constant. `languageProbability` **retirée du
    contrat** (langue toujours imposée, rien à mesurer) — `AsrTranscription` = segments + langue + report.
  - **Boucle cassée** : la répétition est coupée du texte (une occurrence du bloc conservé) et le
    segment concerné porte `WhisperTranscriber.LOOP_BREAK_CONFIDENCE` (0,2). `WhisperTranscriptionResult` : le
    transcriber compte ses pas (priming + queue), le cap mémoire (`isTruncated`) et les gardes de
    boucle (`nbLoopBreaks`) ; `transcribe()` retourne le run.
  - Ids du bench : `WhisperTurboRunnerFactory` lit `generation_config.json` + `added_tokens.json`
    (Documents) via `WhisperModelSettings.fromAssets().withSuppressTokens()` — la suppression reste
    celle de la fixture. **Penser à pousser les 2 json dans Documents à côté des `.pte`.**
  - Tests : `WhisperEngine.test.ts` (8), `WhisperTranscriber.test.ts` sur `WhisperTranscriptionResult` (texte coupé,
    confiance 0,2), `NextTokenScores.logProbabilityOf` (3), harnais partagé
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
  **`loopBreakMs`** (temps du dernier timestamp) ajouté à `AsrTranscriptionReport`/`WhisperTranscriptionResult` pour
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
  en instance — **fin des statiques** côté pipeline), `AsrTranscriptionOptions`, `AsrTranscribeDiagnostics`,
  `AsrTranscription`.
- **`SpeechSegment extends DatedText`** (ex-`AsrSegment` ; + `confidence`, ctor public — la factory
  redéfinie casse le static side TS2417) ; **`DatedText` déménagé** vers `src/InferenceModel/Asr/`
  (ctor public), ré-exporté par le barrel Pipeline.
- **Principe dataclass (décision 14/11)** : `static create` **uniquement** quand il valide un invariant
  (ctor private alors) ; sans validation, ctor public direct.
- **`ParakeetEngine`** (`Asr/Parakeet/`) : adaptateur minimal sur l'`Asr` existant — lit les statiques
  `Asr.MODEL_NAME/VERSION/MAX_AUDIO_MS/PROMPT_LANGUAGE`, 1 segment pleine fenêtre confidence 1 greedy,
  langue sans probabilité (null), options ignorés. Supprimé en T4.
- **`AsrTranscriptionOptions`** — **langue imposée obligatoire** (`language`, décision 14/11 : plus de liste
  de candidates, plus de mode libre — le mode libre est ce qui a disqualifié Parakeet) ;
  `AsrEngineCapabilities` = { identity, maxAudioMs, timestamps } (languageTags supprimé).
- **`StreamTranscriber` réécrit** : ctor `(inputSource, engine, logger)` — chaque `AsrRunInput` = 1 appel
  `transcribe(encryptedPath, language)`, chaque `SpeechSegment` → 1 `SpeechTurn` (asrInput.startMs + segment,
  confidence du segment), identité via `capabilities.identity`. **`StreamTranscriberFactory`** construit le
  `ParakeetEngine` via InferenceModelRegistry et calibre `AudioCutterPolicy.forAsr(capabilities.maxAudioMs)`.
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
- **Langue ASR (décision 14/11, validée)** : langue imposée obligatoire dans le contrat (`AsrTranscriptionOptions.language`),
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
     (Zod → `AsrException`, tags de langue normalisés `<|fr|>` → `fr`, `buildTranscribePrompt(languageTag)`),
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
     `WhisperTokenDecoder`, `WhisperModelSettings`, `WordChoiceRules` + `TimestampRules` +
     `ForbiddenTokens` + `NextTokenScores`, enum `TimestampsMode` (valeurs JSON inchangées) ;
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
  finaux appliqués — `NextTokenRules` (ex-WordChoiceRules), `DecodeStepBuffers` (ex-NextWordBuffers),
  `NextTokenScores` (classe du pas, `pickBest()` dedans), `TimedText` (ex-DatedText, Transcript/),
  `AttributedTimedText`, `AsrEngineCapabilities` (ex-Capabilities), `AsrTranscriptionReport`
  (ex-Diagnostics), `FixedLengthBuffer` côté ExecuTorch. Vocabulaire de référence appliqué :
  `memorizeAudio` (= fill_cross_kv), `scoreNextTokens` (= decode_step), `pickBest` (= argmax),
  plus de « logits » dans les identifiants (réservé aux correspondances/noms .pte).
- **Fix masque séparé (`d96ca2d`)** : purge des positions actives entre deux fenêtres dans
  `DecodeStepBuffers.prepare` + test de non-régression deux-fenêtres (prouvé échouant sans le fix).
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
