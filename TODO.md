# TODO — Tiro Scribe : plan de développement

> **Mis à jour le 10/12/2026.** Réécrit le 11/11 à la suite de `docs/archive/AUDIT.md` ; l'ancien TODO (journal détaillé, chiffres de bench, pièges device, comptes rendus) est conservé dans `docs/archive/TODO-2026-11-11.md`.
>
> **Ce fichier ne contient que ce qui reste à faire.** Un item terminé est supprimé ; son compte rendu va dans le commit ou dans la doc concernée.
>
> **Sources compagnes :** roadmap V1 `docs/V1_ROADMAP.md` · architecture `docs/app_design_architecture.md` · moteur d'inférence `docs/inference-stack-executorch.md` · build `docs/build-and-compilation-guide.md` · boot protégé `docs/AUTH_GATED_BOOT.md` · E2E `docs/plan-e2e-fake-mic.md` · nommage `docs/plan-nommage-inference-pipeline.md`.
>
> **Règle de livraison :** l'agent prépare, l'utilisateur exécute. Aucun commit, push ou action sortante sans « go » explicite dans la conversation courante. Un seul agent à la fois sur le repo, l'émulateur et Metro.
>
> **[ARBITRAGE]** = décision non prise ; ne pas coder au-delà.

---

## 1. État au 10/12/2026

- **Santé (relevé du 05/12, non rejoué depuis) :** tsc 0 erreur · Jest 253 suites / 2 050 verts (1 skip) · naming:check 0 · `proof:bundle` vert · suite E2E 6/6 (Android et iOS).
- **Bouclé depuis le 23/11 :**
  - **Diarisation branchée et bimodale** : `SpeakerAttributionStep` tourne sur device (iPad Pro 11", Pixel 10a) ; enrôlement thérapeute close + far (CAM++ 512-d bruts), naming des centroïdes `max(cos close, cos far)` — `podcast_16k` : bestSim 0,8227, marge 0,2438 ; `VoiceRecognizer` extrait d'`EncounterDiarizer` ; pureté de tour sur durées parlées + marge de phrase τ = 0,03 calibrées (labo 04/12 : 41 → ~15 incertains prévus) ; autopsie des « 31 vs ~16 incertains » close (marges de mix, aucun bug ; `MIX_PURITY_FLOOR = 0.95` rejeté).
  - **Throttle v1 (ex-ComputeBudget)** : machine à états `ThrottleState` (échéance `cooldownUntilMs`, job en vol exclusif), `PacePolicy`, `DeviceStrainMonitor`, `DutyCyclePauseCalculator`, `CoolingDelayEstimator`, `JobResourcePreparer` ; deadlocks batterie 20–50 % et double punition thermique corrigés ; headroom iOS signalé non mesuré — `docs/COOLING.md` § 3-§ 9.
  - **`whenCooled()`** : réveil des attentes cooling sur événement natif de baisse du niveau thermique (12 s → ~4 s mesuré), fallback sonde — COOLING § 3.3.
  - **Horodatage** : heure sur les encounters récents et run id daté des métriques de bench ; affichages `HH:mm` corrigés en fuseau local.
  - **Outillage bench** : logs `[Throttle]` d'observabilité ; purge des encounters de bench via le domaine (manifestes de run + action Purge) ; cible E2E `pixel` dans `PushGolden`.
  - **A1/A2 — collation multi-pistes** : `TranscriptCollator`, `CollationDeltaFormatter`, `speech_track_statements`, `TrackStatementReader` ; `EncounterCollator` calcule la collation et le delta J4 à la demande, **sans `StepKey.Collation` ni table redondante** (export DevConsole).
  - **B1/B2 — live** : `modules/on-device-speech` (iOS 26 / Android 34+), `LivePcmPump` → `LivePhraseCutter` (Silero VAD) + `LiveSpeechTrackWriter` (SODA / `SpeechTranscriber`), `Container.factory`, locale région-qualifiée — validé Pixel 10a.
  - **Lot B — offline-first** : catalogue local `Documents/models/catalog/` (`CatalogCache`, `ModelConfigResolver`, `ModelIntegrity`, `Downloader`) ; pipeline VAD + SODA + Whisper + diarisation + attribution + destruction audio validé **100 % mode avion** sur Pixel 10a.
- **Chantier pipeline V1 (J1-J6) :** formalisation et mesures dans `docs/LIVE_PIPELINE.md`, roadmap et sous-jalons dans `docs/V1_ROADMAP.md`.
- **Petits sujets ouverts (à ne pas perdre)** : Cooling § 10.5 batterie 20–50 % (bande à encadrer) · lots de renommage restants `Exception/` et normalisation DI (§ 5) · option UI « deux doutes distincts » (chevauchement bi-voix vs voix ambiguë, repoussée de l'autopsie du 04/12).

### État au 23/11/2026

- **Santé :** tsc 0 erreur · Jest ≈ 1 443 verts (5-6 skipped) · naming:check 0 · E2E agent-device 6/6 (≈ 10 min) · `proof:bundle` vert, vérifié en CI.
- **Ce qui marche (Android, émulateur) :**
  - onboarding complet, dont le téléchargement de tous les modèles depuis le catalogue (Whisper turbo compris, 1,1 Go, checksums vérifiés) ;
  - enregistrement chiffré (KEK/DEK, format v2), durée **mesurée** sur l'audio écrit, récupération au boot des séances interrompues par un crash ;
  - pipeline en steps `vad → windowing → asr` (Whisper large-v3-turbo int8), déclenché à la fin de chaque séance, reprenable par curseurs ;
  - budget de calcul : allure selon thermique, économiseur, batterie et chargeur ; effacement total pendant un enregistrement ;
  - robustesse : modèle absent (attente), modèle corrompu (réinstallation), erreur passagère (réessai 2 → 5 → 15 → 30 min), kill en plein traitement (reprise), retour au premier plan (reprise), séance sans parole (close) ;
  - outillage : faux micro natif (debug), 6 scénarios E2E contre une référence figée, overlay de dev, preuve que rien de dev n'entre dans le bundle release.
- **Ce qui manque :** diarisation débranchée depuis le 20/11 (tours `unattributed`) · aucune exécution garantie app cachée · iOS jamais testé de bout en bout · aucune mesure sur device physique · écrans en partie sur données d'exemple · pas de gate Wi-Fi · catalogue servi par un mock HTTP non authentifié.
- **Stack :** RN 0.88.0 · Expo 58 (expo-router, dev-client) · Hermes · `@legendapp/state` (côté UI uniquement) · Paper MD3 + Lucide · expo-sqlite (SQLCipher) + MikroORM 7.2.15 (kysely-expo) · `react-native-executorch` 1.0.0 (patché `share_memory_arenas`) · quick-crypto · modules natifs `secure-recorder`, `device-status`, `mel-spectrogram` (Nitro) · pnpm · Jest 30 · Biome · ast-grep · typesafe-i18n (en/fr) · agent-device (E2E).

---

## 2. Décisions actées

| Sujet | Décision |
|---|---|
| **Gratuité** (06/11, confirmé 11/11) | L'app est gratuite. Ne devient payant que ce qu'un coût récurrent impose. |
| **Serveur** (11/11, précisé 10/12) | **Aucun serveur de données.** Le catalogue est local (`Documents/models/catalog/`) avec repli HTTPS vers le dépôt HF ; la signature / authentification du catalogue distant reste **[ARBITRAGE]** (M2). Aucune mesure, aucune donnée de séance ne passe par un serveur. |
| **Modèles** (23/11) | Fichiers hébergés sur le dépôt Hugging Face `Diwatt/tiro-scribe-models`, décrits par le catalogue (capacité, id, version, fichiers par rôle, taille, sha256). L'app ne lit un modèle que par l'installeur, par rôle, jamais par nom de fichier. Chemins distincts par modèle (l'installeur juge un modèle installé dès que ses fichiers sont présents). |
| **Versions supportées** (26/11) | iOS 26 et plus (seul iOS qui permet de continuer un traitement lancé par l'utilisateur : `BGContinuedProcessingTask`). Android 12 (API 31) et plus, soit ~78 % du parc (distribution du 26/11) ; Android 15+ seul n'en couvrait que ~41 %. Un appareil qui ne se met pas à jour n'est pas supporté. Le seuil de RAM (`HardwareGuard`, M6) exclut en plus les appareils trop justes. |
| **Incognito** (05/11, confirmé 11/11) | Hors V1. |
| **Durée d'une séance** (22/11) | Mesurée par le natif sur l'audio écrit (octets en clair / octets par seconde), jamais déclarée par l'appelant ; recalculée depuis le fichier pour une séance interrompue par un crash. |
| **Pipeline** (22/11) | Graphe de steps (`Step`, `StepGraph`), une file `QueueItem` par (encounter, step), curseurs en base. `PipelineLifecycle` est la seule porte d'entrée ; il réagit à des annonces (enregistrement, modèle installé, premier plan, réessai) et ne fait aucun traitement lui-même. Un step déclare sa capacité de catalogue ; ajouter une passe = un step de plus. |
| **Moteur d'inférence** (28/10, précisé 10/12) | ExecuTorch, seul moteur, via `react-native-executorch` 1.0.0 exclusivement. Aucun LiteRT-LM, llama.cpp ou ONNX Runtime. Graphes figés en taille d'entrée. Tout `.pte` passe par `ReactNativeExecuTorchBackend` (fichier absent → `ModelUnavailableException`). Exception : le STT natif de l'OS est un service système, hors `ModelCache`. |
| **Paliers matériels** (10/12) | Capabilities génériques (`vad`, `pitch`, `speaker_id`, `asr`, `llm`, `embedding`), jamais un nom de modèle. ≥ 6–8 Go : Whisper turbo int8/int4 + Gemma 4 E2B (XNNPACK `8da4w`, MLX `int4`, pas de Vulkan en 0.11.x). 4 Go : Whisper turbo **int4** `8da4w` (~500–700 Mo) + Qwen 3 1.7B `int4` ou LFM 2.5 1.2B ; pas de Gemma 4 E2B. CREPE et embedding identiques aux deux paliers. |
| **Android / accélération** (10/12) | Pas d'équivalent universel à Core ML/ANE : QNN limité Snapdragon, Vulkan fragile sur décodeur autorégressif. Cible = CPU XNNPACK + KleidiAI + `int4` `8da4w`, compensée par Silero VAD et l'exécution différée. Aucune promesse NPU générique. |
| **Séquentialité mémoire** (10/12) | Un seul modèle lourd à la fois : `ModelCache.freeExcept` + `JobResourcePreparer`. `asr` et `llm` ne cohabitent jamais ; J4 et J6-résumé partagent la réservation LLM, puis `embedding` décharge le LLM. |
| **Cycle de l'audio** (11/11, précisé 10/12) | L'analyse est **un seul run** composé de plusieurs passes. L'audio n'existe jamais en clair sur disque : déchiffré en RAM, bloc par bloc. **Il est détruit par `AudioDestroyer` après `ProsodyStep`**, avant les steps LLM ; aucun step ultérieur ne relit le PCM. Pas de lecture audio, pas d'option de conservation. |
| **Interchangeabilité** (28/10) | Aucune fidélité à un modèle. Dimensions, sample rate et paramètres lus depuis la config du modèle actif. Changer de modèle de locuteur impose de recalibrer les biocodes. |
| **ASR** (10/11, intégré 23/11, paliers 10/12) | **Whisper large-v3-turbo** int8 8da8w-v2 (encode 664 Mo + state 440 Mo) sur ≥ 6 Go ; **int4 `8da4w`** (~500–700 Mo) sur 4 Go. Parakeet abandonné et supprimé (22/11). Plan B : whisper-small du catalogue `react-native-executorch`. |
| **LLM** (10/12) | Runtime `createLLMRunner` (RNE 1.0.0, API impérative hors React). Gemma 4 E2B sur ≥ 6–8 Go ; Qwen 3 1.7B / LFM 2.5 1.2B sur 4 Go. Gemma 4 E2B : ~2,8 B de tables PLE et prefill communautaire souvent limité à 512 tokens → export `.pte` maison si nécessaire. Aucune réécriture de texte : garde-fou déterministe. |
| **Limite ASR connue** (13/11) | Les passages où **deux personnes parlent en même temps** produisent des erreurs. Limite acceptée pour la V1 : ces passages doivent rester signalables (M4). Convention de vérité terrain : `[?]` = inaudible, `[mot ?]` = douteux (overlap), exclus du scoring. |
| **Correction LLM** (13/11) | Mesurée sur Mac via llama.cpp (Gemma 4 E2B GGUF). **À revalider avec ExecuTorch sur le téléphone** avant toute intégration. |
| **Validation d'un modèle** (10/11) | Tout modèle et toute variante quantifiée sont mesurés **sur les fixtures du domaine et sur le runtime cible** avant intégration. |
| **Langue ASR** (14/11) | Toujours imposée au moteur. Langue par défaut sur le thérapeute, langue sur chaque encounter (modifiable) ; la changer après transcription relance la transcription après confirmation. |
| **Renommages vs données persistées** (15/11) | Pas de migration de données avant la release (aucune donnée à conserver). Les valeurs persistées (statuts, libellés) ne changent qu'avec une vérification explicite. |
| **Lecture de l'audio** (06/11) | Pull itératif : `openDecryptedStream(path)` → `readNext()` / `close()`. |
| **Autres modèles** | Locuteur : CAM++ (512-d) · VAD : Silero v5 · Pitch : CREPE tiny, remis en cause (M5). |
| **Biocode** (28/10) | `Biocode = ProjectionMatrix × SpeakerVector`, matching par cosinus. Seuils : 0,40 (thérapeute / patient), 0,38 (multi-séances). |
| **Mesures vocales** (09/11) | Calculées sur l'appareil, en différé. L'app mesure, elle n'interprète pas. |
| **Fixtures audio** | Voix réelles pour toute mesure de qualité ; elles ne quittent jamais la machine de dev ni l'appareil. L'E2E n'utilise que `podcast_16k.wav` (et son extrait), jamais d'audio clinique. |
| **E2E** (22/11) | agent-device (Argent retiré). Scripts `.ad` versionnés dans `e2e/flows/`, secret uniquement via `${UNLOCK_SECRET}` / `AD_VAR_*`, jamais `replay -u` sur un script avec secret. Un scénario attend un état publié (testID, `PipelineActivity`), jamais un délai fixe. Référence golden versionnée (`e2e/golden/`), poussée par un seul script sur chaque plateforme, citée par son sha256 dans chaque verdict ; un verdict porte aussi le stamp du bundle testé (`STALE_BUNDLE` sinon). Capture et bornes : une golden commune, au bit près. Texte : une golden par plateforme (le runtime diffère, constat du 25/11), plus une garde de qualité contre la vérité humaine. |
| **Outillage hors release** (22/11) | DevConsole, overlay, faux micro, Storybook : absents du bundle release, prouvé par `pnpm proof:bundle` (CI `bundle-proof.yml`). Faux micro Android : gate d'exécution `FLAG_DEBUGGABLE` (choix validé) ; iOS : `#if DEBUG`. |
| **Nommage** (20-23/11) | Doctrine `AGENTS.md` + règles ast-grep : précédence projet > TypeScript > Symfony ; pas de préfixe `I` ni de suffixe `Interface` ; pas d'idiomes Rust ; vocabulaire `wait` (jamais `defer`) et `processing` (jamais `drain`) ; mots vides interdits (`Detail`, `Info`, `Data`, `Manager`…, liste en cours). |
| **Outils conservés** | Lucide · ESLint pour l'ordre des membres uniquement · Storybook et DevConsole (hors release). |

---

## 3. Pièges actifs

| Piège | Règle |
|---|---|
| **Patchs pnpm** | Quatre patchs : `@mikro-orm/core@7.2.15`, `@mikro-orm/sql@7.2.15` (chaque bump MikroORM les casse : `pnpm patch` → `perl scripts/patch-mikroorm.pl <dir>` → `pnpm patch-commit`), `react-native-blob-util@0.25.1`, `react-native-executorch` (`share_memory_arenas = true`, indispensable au state `.pte` multi-méthodes). Ne jamais supprimer `pnpm-lock.yaml`. |
| **APK périmé** | `Cannot find native module 'X'` = APK plus ancien que `package.json`. Rebuild incrémental (`pnpm heavy … :app:assembleDebug`) + `adb install -r` avant chaque série de runs. |
| **Config Babel** | Metro ne relit pas `babel.config.js` à chaud : arrêter Metro puis `--reset-cache`. |
| **`.so` périmé après un bump natif** | Warning de version Nitro, `TypeError: undefined is not a function` dans quick-crypto : clean Gradle puis rebuild. |
| **Un seul agent, un seul Metro** | Chaque sauvegarde dans `src/` ou `app/` recharge l'app et la reverrouille : un agent qui édite pendant qu'un autre rejoue un scénario tue le replay. |
| **`proof:bundle`** | S'auto-protège avec `HeavyTask` : ne jamais l'envelopper dans `pnpm heavy` (deadlock). Exige ~40 % de mémoire libre : couper l'émulateur si besoin. |
| **Secrets** | `.agents/secrets.env` doit être en fins de ligne Unix (le CRLF casse la saisie hors runner). Le secret ne passe que par un `.ad` avec `${UNLOCK_SECRET}`. |
| **Banc émulateur** | Le chargeur virtuel est toujours branché : simuler un débranchement par `FakeDeviceStateReader.simulateChargerUnplugged()`. Un émulateur frais télécharge 1,1 Go à l'onboarding. Play Store désactivé (ses mises à jour tuaient l'app en plein traitement). 6 Go de RAM (`hw.ramSize=6144`, décision du 23/11) : à 4 Go, l'app lancée ne laisse que ~1,2 Go disponibles et le budget refuse l'ASR en boucle (seuil 1,6 Go). Chaque run E2E raté laisse des encounters non finis qui chargent les boots suivants : un scénario nettoie ses encounters. |
| **Session agent-device orpheline** | Un replay en échec peut laisser session et claim dans son daemon : `agent-device --state-dir <dir> close --session tiro-e2e`, ou `device status --stale` + `device release --stale`. |
| **DevConsole** | Côté UI, préfixe `file://` obligatoire ; côté natif, chemin POSIX sans préfixe. |
| **Device physique** | `10.0.2.2` injoignable : `.env.local` avec l'IP LAN, puis redémarrer Metro (catalogue servi par `pnpm mock:server`). |
| **Page de 16 KB** | Bloquant pour Google Play (M6). |
| **Échec d'unlock non classé (16/11)** | Mauvais mot de passe → snackbar brute `Cipher.final(...)` au lieu du message i18n. Lot UX (M2). |
| **Reset du coffre (18/11, 21/11)** | « Reset and start setup » réussit sur un setup interrompu par un crash, échoue sur l'état orphelin (`hasKeyfile: false`, alias AndroidKeyStore non purgé ; contournement : réinstaller). Lot UX (M2). |

---

## 4. Jalons

Ordre : M0 → M1 (mesures) en parallèle de M2 → M3 → M4. Objectif : une séance réelle traverse l'app, sur Android et iOS, et la transcription avance même app cachée.

### M0 — Stabiliser

- [ ] **Évolution du schéma** (constat du 24/11) : une colonne `NOT NULL` ajoutée à `encounters` par la synchronisation additive (`schema.update()`) a fait reconstruire la table sur SQLite ; la reconstruction a échoué sur la base peuplée, laissé `encounters__temp_alter` orpheline, et **chaque déverrouillage échouait ensuite en silence** (« Tiro is locked », promesse non attrapée). Les tests partaient d'une base vide. Règles : toute modification d'une table existante passe par une migration versionnée (`SchemaMigrator`) ; un test échoue si le schéma des entités diverge du schéma obtenu par les migrations ; les migrations sont testées sur une base peuplée ; décider le retrait de la synchronisation additive (avant M6).
- [ ] **Course sur la connexion SQLite** (constat du 24/11, non reproduit le 25/11) : « Transaction is already committed » (kysely) au lancement d'un scénario, à froid, sur Android. Cause de fond identifiée le 25/11 : une seule connexion kysely-expo, un `EntityManager` global, et plusieurs écrivains lancés sans attente (boot du pipeline pendant que l'UI post-unlock écrit, `markRecordingStopped()` qui relance le worker pendant que `stop()` écrit encore, reprises au premier plan ou après installation). Reproduire l'entrelacement dans un test jest, puis sérialiser les transactions.
- [ ] **Déverrouillage jamais muet** : toute erreur après la saisie du mot de passe (`UnlockState.unlock()`) s'affiche et propose la voie de récupération, au lieu d'une promesse non attrapée.
- [ ] **CI** : ajouter `pnpm run type-check` (et naming:check) à `ci.yml`.
- [ ] **Dépôt** : commit la suppression de `repomix-output.xml` et `nohup.out` (déjà supprimés du disque) · supprimer la branche `spike/executorch` · supprimer la branche distante `sauvegarde/pipeline-asr-v3` (entièrement contenue dans `dev`) · supprimer les vestiges ONNX Parakeet du dépôt HF (`asr/{en,low,mid,high,multi}`).
- [ ] **Aligner `AGENTS.md`** : fichiers référencés inexistants, modèles périmés, `src/Navigation/` disparu, règles contradictoires. Détail : `docs/archive/AUDIT.md` §6.
- [x] Documenter la raison du patch `react-native-blob-util` (docs/build-and-compilation-guide.md, section « Dependency patches »).

### M1 — Qualité et performance de l'ASR

- [ ] **[ARBITRAGE] Seuils go / no-go avant de mesurer** : taille téléchargée, pic RSS, WER sur fixtures du domaine, RTF, sur Pixel 10a et sur un iPhone physique. En cas d'échec : plan B.
- [ ] **Mesures device** (Pixel 10a, puis iPhone) : RTF sur fenêtres pleines, pic mémoire, chargement à froid, podcast complet, sonde de gel JS (`JsFreezeProbe`, commit 3 du plan E2E, `metrics.jsonl`). Le gel du thread JS pendant Whisper est résolu : `executeAsync` C++ sur `Model` (worker natif persistant unique, résolution via `CallInvoker`) — l'UI reste réactive pendant l'encodeur (~8 s) comme pendant la boucle de décodage, validé Pixel 10a et iPad physique (18/12/2026).
- [ ] **Écart ASR iOS / Android** (constat du 25/11) : même `.pte`, mêmes fenêtres au bit près, sortie déterministe sur chaque plateforme, mais textes différents (simulateur iOS : 13,2 % de WER contre la vérité humaine sur l'extrait, Android 10,7 %). Le nombre de threads n'y est pour rien (testé à 4 et 6). Cause probable : les builds ExecuTorch / XNNPACK embarqués par `react-native-executorch` diffèrent entre plateformes (noyaux de quantification dynamique). Échantillon trop petit (203 mots) pour conclure : mesurer sur le podcast complet et la référence continue, **sur un iPhone physique** (le simulateur exécute une autre tranche du binaire). Si l'écart se confirme : versions et options de build par plateforme, question aux mainteneurs RNE.
- [ ] **Worklet** : sortir la boucle de transcription du fil de l'interface si la sonde montre un gel.
- [ ] **T1 — reste** : concordance Mac et WER device en décodage libre contre la référence continue (144 phrases ; la correction de la référence est à faire côté F.).
- [ ] Instrumenter la mémoire native par programme (gels de l'émulateur sur les runs longs, fuite suspectée).
- [ ] Piste int4 : la version int8-int4 turbo de `larryliu0820` dans notre harnais WER ; si elle tient (~2 pts de notre int8), reprendre sa recette pour nos exports (~500 Mo au lieu de 1,1 Go) — **devient le défaut du palier 4 Go** (cf. `docs/V1_ROADMAP.md` § 2.2).
- [ ] Quantifier l'embedding des tokens du décodeur (vérifier le doublon avec `proj_out`) : ~200 Mo de moins.
- [ ] Piste PT2E statique calibrée (cos 0,997 en eager vs 0,980 pour 8da8w-pc) : à juger sur le WER.
- [ ] Issue `react-native-executorch` : Whisper turbo au catalogue ? exposer `share_memory_arenas` dans `loadModel` (l'utilisateur s'en charge).
- [ ] Gardes anti-boucle : pistes (relance depuis le dernier timestamp fiable ; texte daté au-delà de la dernière parole VAD) à n'activer que si les données le justifient ; seuil actuel à revalider sur la référence continue et des enregistrements cliniques.
- [ ] Réévaluer la sélection de l'ASR par device (échelle de modèles, repli) à la lumière de la taille de turbo.

### M2 — App utilisable de bout en bout

*Sortie : une séance enregistrée au micro s'affiche transcrite, fiche et accueil sur données réelles, sans DevConsole, téléchargements maîtrisés.*

- [ ] **Destruction de l'audio** : `destroy(path)` natif et `AudioDestroyer` existent, mais le déclencheur attend aujourd'hui que **tous** les items de la file soient terminés. Le déplacer pour détruire **dès la fin de `ProsodyStep`**, avant les steps LLM ; aucun step ultérieur ne relit le PCM.
- [ ] **Enregistrement incomplet** : exposer `recoveryStatus` en TS ; signal persisté et visible sur la fiche quand l'audio est plus court que prévu ou interrompu ; une séance sans parole affiche « aucune parole détectée », pas un transcript vide. On transcrit toujours ce qui existe (jamais `Failed` pour une troncature).
- [ ] **Fiche séance** : renommer `EncounterDetail*` → `EncounterScreen*` ; statuer sur `TranscriptDetailScreen` (doublon probable de l'onglet Transcription) ; écrans sur données réelles (`HomeScreen`, fiche, `SubjectsScreen`) ; `EncounterSample` ne sert plus qu'à Storybook.
- [ ] **Organisation de `src/Screen`** : un seul sens pour le suffixe `Screen` (une page = une route), branchement de l'état dans les routes `app/`, écrans purs (props seules, story) dans `src/Screen`, un dossier par fonctionnalité contenant ses parties, ses modèles d'affichage et son presenter (fin du fourre-tout `Display/`), `XScreenDisplay` → `XPresenter`, doublons et wrappers supprimés.
- [ ] **Écrans non branchés** (~1 080 lignes signalées par knip : `UnlockScreen`, `QueueScreen`, `EncounterHubScreen`, `AnalysisScreen`, `ExportSheet`, `PreEncounterSheet`, `PatientSheetScreen`, `Setting/*PageScreen`, `ModelsStepScreen`, `IncompatibleScreen`) : **[ARBITRAGE]** maquettes de la future UI ou restes à supprimer.
- [ ] **File « À transcrire », non branché** (écran aligné sur la maquette le 27/12) : la durée restante (`remainingMinutes`, aucune estimation côté pipeline) et le bouton « Reprendre » d'une séance interrompue (`onResume`, aucune relance à la demande d'une séance). Les deux props existent sur `QueueScreen`, la route ne les passe pas.
- [ ] **Gate Wi-Fi des téléchargements** (constat du 23/11) : aucun contrôle réseau dans `InferenceModel/` ; l'onboarding passe 1,1 Go en cellulaire avec simple confirmation, la réinstallation après corruption sans rien demander. Une seule gate, côté `Downloader`, avec l'audit : reprise par `Range`, file persistée, checksum strict.
- [ ] **[ARBITRAGE] Catalogue sans serveur et authentifié** : aujourd'hui servi par un mock HTTP en LAN non authentifié, alors que ses hashes décident quel binaire d'inférence s'exécute. Pistes : catalogue embarqué et mis à jour avec l'app · fichier statique hébergé sur HF (HTTPS) et **signé** (clé publique embarquée). Puis rendre `EXPO_PUBLIC_API_BASE_URL` non obligatoire et retirer le mock du chemin de release.
- [ ] **Traçabilité** : ajouter l'empreinte du fichier (sha256 du catalogue) au stamp `id@version` des transcriptions.
- [ ] Évaluer l'embarquement de Silero et CAM++ en assets pour ne télécharger que l'ASR.
- [ ] Parcours d'initialisation complet : vérification matérielle → téléchargement avec taille affichée → prêt ; écran `incompatible` branché.
- [ ] Boot : écran d'erreur quand la base existante est illisible (crash aujourd'hui).
- [ ] `keyfile.json` écrit de façon atomique avant toute écriture en base ; base sans keyfile → réinitialisation explicite.
- [ ] Base présente sans session ouverte → diriger vers `/restore` (pas de second thérapeute).
- [ ] **Lot UX coffre** : message i18n sur mauvais mot de passe ; classer et journaliser les deux états du reset (setup interrompu, état orphelin).
- [ ] Décider du sort de `/profile-attributes`.
- [ ] `Context/ServicesProvider` : brancher ou supprimer les services `null`.

### M3 — iOS et traitement en arrière-plan (« daemon »)

*Sortie : sur Android et iOS, une séance terminée continue d'être transcrite app cachée, dans les limites de chaque système, et ces limites sont mesurées et assumées dans l'UX.*

**M3a — iOS au simulateur : fait le 25/11** (build, SQLCipher, onboarding, suite agent-device 6/6 sur iOS ; écart ASR suivi en M1).

**M3b — Faisabilité : rapport du 25/11.** Android : service au premier plan `mediaProcessing` (API 35+, 6 h / 24 h remises à zéro au premier plan) viable en fin de séance ; WorkManager ne peut pas démarrer ce service depuis l'arrière-plan, donc pas de long traitement après que l'app a été tuée. iOS : `BGContinuedProcessingTask` (iOS 26) viable en fin de séance, à valider sur iPhone (debug BGTaskScheduler impossible au simulateur) ; `BGProcessingTask` relance l'app tuée mais coffre verrouillé. Mode audio : banni.

**Décision du coffre (réveil à froid)** — **[ARBITRAGE]**, par défaut option (b) : on ne traite que tant que l'app est vivante (service Android, tâche continuée iOS), aucun changement cryptographique. Alternative si le besoin « nuit, app tuée » se confirme : une file de travail et une boîte de sortie chiffrées par une clé matérielle accessible après le premier déverrouillage (comme la clé audio), importées en base au déverrouillage suivant ; conséquence : des transcripts existent temporairement hors de la protection du mot de passe. La clé de base lisible sans secret humain est rejetée.

**M3c — Implémentation, dans l'ordre**
- [ ] **Lot A** : contrat TS sur le modèle des autres annonces (un flux souscrit dans `start()`, désabonné dans `stop()`, ouverture et fermeture d'une fenêtre de traitement en arrière-plan, avec sa source) ; l'API publique de `PipelineLifecycle` ne grossit pas. Métriques.
- [ ] **Lot B — les deux plateformes ensemble, isomorphe** (décision du 26/11) : un seul module `background-processing`, Kotlin et Swift isomorphes (mêmes classes, mêmes méthodes, même contrat), une façade TS. iOS 26+ : `BGContinuedProcessingTask`. Android : un seul service au premier plan, dont seul le type déclaré dépend de la version (≥ 35 `mediaProcessing` avec `onTimeout` du système ; 34 `specialUse`, déclaration Play Console ; 31-33 sans type) ; pas de minuterie artificielle sous 35, le service s'arrête quand la file est vide. Ce qui ne se prouve que sur appareil est listé et validé avant diffusion.
- [ ] **Matrice de test** : AVD API 31 (minimum), 34, 35 et 37 ; simulateur iOS 26 (minimum) et le plus récent disponible. Suite E2E complète sur la version la plus récente ; scénario d'arrière-plan sur chaque version de la matrice.
- [ ] **Lot D** (après mesure du besoin) : nuit, app tuée — seulement si l'option alternative du coffre est retenue. Utiliser alors `expo-background-task` (WorkManager / BGTaskScheduler, tranches de quelques minutes planifiées par le système) plutôt qu'écrire ce code nous-mêmes ; il ne remplace pas le module `background-processing`, qui couvre la fin de séance (traitement immédiat, long, avec progression).
- [ ] E2E : scénario « séance terminée → app en arrière-plan → transcrite » sur Android et iOS.
- [ ] Bench soutenu de 30 minutes en charge, app cachée : temps par unité, throttling thermique.
- [ ] Robustesse de l'enregistrement : une heure écran verrouillé, appel entrant, perte du focus audio, disque plein.
- [ ] Mesurer le PBKDF2 (600 000 itérations) au déverrouillage ; documenter s'il tourne en natif.
- [ ] Planificateur soumis au déverrouillage et kit de récupération sur l'écran d'unlock (`docs/AUTH_GATED_BOOT.md`, étapes 3 à 6).

### M4 — Locuteurs

- [x] **Brancher la diarisation** ✅ 10/12 — `SpeakerAttributionStep` (`StepKey 'speaker-attribution'`, `dependsOn: asr`, une unité par encounter, rejouable) tourne sur device ; `StepNeeds.capabilities` porte vad + speaker_id ; stamp `speaker-campp@<version>`.
- [ ] Rendu : locuteur par tour (thérapeute / patient) dans l'onglet Transcription de la fiche ; tour à faible confiance marqué « ? ».
- [ ] E2E : tous les tours labellisés et cohérents sur le podcast (mono-voix) ; exactitude réelle sur une fixture à deux voix (locale, jamais clinique) en bench DevConsole.
- [ ] **Marquage automatique « incertain »** : passages à deux voix simultanées (diarisation) aidés de la confiance Whisper ; champ `confidence` par tour ; même sémantique que `[mot ?]`.
- [ ] Recréer le biocode du thérapeute avec le front-end actuel (fbank 80 natif + normalisation par bande).
- [x] Parité fbank natif ↔ torchaudio-kaldi (le seuil suppose l'équivalence). ✅ 03/12 — cosinus 1.0000000 (écart max 4,7e-04) sur 5 phrases du podcast : probe desktop `fixtures-local/diarlab/fbank80_probe.cpp` (config `tiro_compute_mel_filter_bank` à l'identique, dither 0) vs `torchaudio.compliance.kaldi.fbank`. La mean-norm par bande (porte du front-end committé) est aussi portée dans le labo (`diarlab_common.subtract_per_band_mean`) — sans elle, tout cosinus gonfle à 0,92-0,99 (le labo du 02/12 était dans ce régime gonflé).
- [ ] Contrôle de qualité du calibrage à l'onboarding.
- [ ] Imposteurs multi-thérapeutes dans le harnais de calibration.
- [ ] **Recalibrage vocal après onboarding** : le thérapeute persisté garde son biocode à vie, sans chemin de re-capture. Deux motifs : biocodes dégradés stockés avant le contrôle qualité (installations passées, captures émulateur bypassées), voix qui dérive dans le temps (maladie, âge) — les scores de matching se dégradent sans erreur visible. Chemin naturel : action « recalibrer la voix » dans un écran de réglages (recapture + `setBiocode`, pattern `TherapistSeeder.seedFromRecording`).
- [ ] `Patient` : biocode différent du thérapeute → nouveau patient ; deuxième séance du même duo → même patient (0,38).
- [ ] Timeline par locuteur : durée parlée, tours, ratio patient / thérapeute.
- [ ] Validation de bout en bout sur fixtures réelles.

### M5 — Résumé et prosodie → fusionné dans J5 / J6

*Ce jalon est absorbé par M7 : **J5** (prosodie, `docs/plan-prosodie-j5.md`) et **J6** (résumé, RAG, `docs/EMBEDDINGS.md`). Restent ici les arbitrages transverses qui ne relèvent d'aucun des deux.*

- [ ] **[ARBITRAGE] Périmètre de la première bêta** : prosodie et résumé en font-ils partie, ou la bêta sort-elle après ?
- [ ] **[ARBITRAGE] Cadre réglementaire** : MDR, consentement du patient, données de santé et empreinte vocale (RGPD) ; avis MDR avant le résumé comparé J6.
- [ ] **[ARBITRAGE]** Données détaillées persistées par séance (`HighResTranscription`).
- [ ] DSP client : normalisation EBU R128 pour la transcription uniquement.
- [ ] Alignement des mots du transcript sur les `VoiceFrame`.
- [ ] Bench du pipeline complet sur Pixel 10a, étage par étage (`psycho_tcc_16k.wav`, `entretien_clinique_lea_16k.wav`, `farfield_tv_16k.wav`).

### M6 — Bêta distribuable

- [ ] Alignement 16 KB de toutes les bibliothèques natives (`check-elf-alignment`).
- [ ] Build release minifié : vérifier quick-crypto, Nitro et ExecuTorch.
- [ ] EAS : à trancher.
- [ ] `HardwareGuard` : seuils de RAM et de modèle recalés sur les **paliers** (10/12). ≥ 6–8 Go : turbo int8 ~1,1 Go téléchargés, ~2,5 Go de pic mesuré. 4 Go : turbo **int4** (~500–700 Mo), LLM Qwen 3 1.7B / LFM 2.5 1.2B, jamais Gemma 4 E2B. Mesurer sur l'appareil le plus bas de gamme supporté, Android et iOS. Sur un appareil trop juste, le budget attend indéfiniment (`memory-insufficient`) : l'app doit dire « appareil insuffisant » au lieu d'attendre en silence.
- [ ] Tests d'écran : réparer le rendu des composants sous Jest (`react-native/react-private-interface` introuvable).
- [ ] Exclure la base et le keyfile des sauvegardes iCloud et Android.

### M7 — Pipeline V1 : J3.2 → J4 → J5 → J6

*Roadmap détaillée, invariants matériels et critères : `docs/V1_ROADMAP.md`. Mesures J1-J3 : `docs/LIVE_PIPELINE.md`. Design du graphe : `docs/plan-pipeline-live-differe.md`. Spécifications : `docs/plan-prosodie-j5.md` (J5), `docs/EMBEDDINGS.md` (J6).*

**Ordre canonique post-séance** : capture live → `vad` / `segmenting` → `asr` → diarisation + `speaker-attribution` → `prosody` → `AudioDestroyer` → `speaker-arbitration` → `session-summary` → `embedding-index`.

**Qualité du transcript — ordre acté 13/12** : (1) normalisation DSP pré-ASR + fenêtrage et gardes anti-boucle → (2) J3.2 témoin chirurgical → (3) débruitage ML conditionnel par SNR, seulement si les mesures sur fixtures le justifient. La post-correction LLM est écartée de la V1 (latence, gain incertain).

- [x] **J1 — Source audio émulée** : `podcast_16k` rejoué en ×1 temps réel dans le pipe micro (faux micro natif existant, gate debug) ; byte-identity et déterminisme de carte conservés. ✅ 05/12 — carte Benchmark `SyntheticMicrophoneCard` (armement ×1/×10 depuis l'app) ; cadence ×1 **+0,9 %** sur Pixel 10a (relevés du `.dat` en vol, critère ±2 %).
- [x] **J2 — Silero VAD live à l'enregistrement** : carte produite au fil de l'eau (dual stream), écart live / relecture < 5 ms par borne, pass `vad` offline relégué en repli de reprise, zéro retard d'écriture chiffrée, thermique Nominal sur 10 min. ✅ 07/12 — couverture live 100 % (106 800 ms ≥ durée), **0 job `VadStep` offline** (item `vad` complété via `completeItemWithoutJob`), thermique Nominal, 0 sonde cooling ; seed relu à l'admission (`getPersistedCursorOf`) + statuts colonne-scopés (fix clobber du curseur live). Reste ouvert : équivalence < 5 ms par borne, suppression du pass Défaut, verrou 10 min.
- [x] **J3.1 — Spike STT natif on-device (mesures à blanc)** : comparatif Pixel 10a SODA / iPad A12Z `DictationTranscriber` / Mac M5 Pro `SpeechTranscriber` sur `podcast_16k`, matrice matérielle actée et notes SDK Apple. ✅ 08/12 — `SpeechTranscriber` = signal complet (timings 100 %, confiance 100 % méd. 0,962, ponctuation native, rappel 95,1 %, WER 17,9 %), SODA = partiel (timings 95 %, ponctuation, sans confiance, WER 37,1 %), A12Z et API 31–32 = **repli Whisper seul** — voir `docs/LIVE_PIPELINE.md` § 5.
- [ ] **J3.2 — Fusion des signaux** : tranché le 13/12 en mode **témoin chirurgical** — `EncounterCollator` en détecteur d'anomalies (trou / divergence forte → retry ciblé ou marquage incertain), jamais en fusion mot-à-mot ; repli transparent sur les appareils sans STT natif (A12Z, Android API 31–32). Les tranches A (collation) et B (live) sont faites.

**J4 — Socle LLM ExecuTorch et arbitrage des locuteurs**

- [ ] **J4.0 — Runtime & bench** : encapsuler l'API **impérative** `createLLMRunner` / `prefill` / `generate` / `dispose` (RNE 1.0.0, hors hook React), l'intégrer à `ModelCache` / `freeExcept`, catalogue `llm` hors onboarding ; banc DevConsole Pixel 10a : load time, RAM/PSS avant / pic / après `dispose()`, tok/s prefill et decode sur prompt court **et** prompt de 2 000–3 000 tokens.
- [ ] **J4.1 — Entrées pures** : `speakerPurity`, `speakerReliability`, `wardMargin` en champs optionnels du JSON `SpeechTurn` (rétrocompatible) ; `ArbitrationRequest` + fenêtre de dialogue bornée, testables sans modèle.
- [ ] **J4.2 — `SpeakerArbitrationStep`** : step sous `Throttle`, `freeExcept([])`, prompt compact versionné, garde-fou déterministe « texte invariant » (JSON cassé ou texte modifié → statu quo), audit structuré sans PII.
- [ ] **J4.3 — Validation** : `podcast_16k` ≥ 80 % des incertains corrigés, zéro faux flip, < 60 s ; mesure du palier 4 Go (Qwen 3 1.7B vs Gemma 4 E2B).

**J5 — Prosodie (`docs/plan-prosodie-j5.md`)**

- [ ] **J5.1 — Runner & persistance** : `ProsodyStep` (clé existante) après `speaker-attribution`, avant `AudioDestroyer` ; métriques **par tour/segment**, schéma cible et migration versionnée si une table change ; parité device/desktop, coût et RAM mesurés.
- [ ] **J5.2 — Marqueurs** : F0 médiane / dispersion en demi-tons / étendue / stabilité (CREPE) ; latence, débit, pauses, ratio de parole, chevauchements ; RMS dB et ratio voisé/non-voisé (DSP).
- [ ] **J5.3 — Onglet Prosodie** : séance + évolution longitudinale par rapport à la baseline patient ; recalcul après correction manuelle de locuteur sans audio.

**J6 — Mémoire clinique, RAG et synthèse (`docs/EMBEDDINGS.md`)**

- [ ] **J6.1 — Embedding & index** : capability `embedding` (`createTextEmbedder`), arbitrage du modèle sur recall@k, `TranscriptChunk` + FTS5 + cosinus Hermes (pas de `sqlite-vec`), `EmbeddingIndexStep`.
- [ ] **J6.2 — Résumé de séance** : `SessionSummaryStep` Map-Reduce par blocs ~10 min, réutilise le LLM de J4 puis le libère ; citations vérifiées, contexte ≤ 4 096 tokens.
- [ ] **J6.3 — Recherche et synthèses** : recherche ponctuelle + évolution, synthèse longitudinale, **résumé comparé** transcrit vs notes du praticien ; avis MDR avant livraison.

**Transverse V1**

- [ ] **iOS iPhone SE 3** : `SpeechTranscriber`, limites `jetsam` 4 Go (Whisper `int4`, LLM palier 4 Go, MLX), reprise après kill.
- [ ] **UI & workflow** : correction locuteur/mot en 1 tap avec recalcul prosodie, onglet Prosodie, notes praticien + vue comparée, recherche RAG, onboarding adapté au palier RAM.
- [ ] **Endurance** : séances 30–60 min, interruptions OS, reprise après kill, thermique/batterie.

---

## 5. Hygiène (au fil de l'eau, jamais bloquant)

- [ ] **Code mort** : knip en devDependency avec une config qui connaît expo-router, Storybook, jest et les workspaces (`pnpm deadcode`) ; rapport, puis décision fichier par fichier.
- [ ] **Mots vides** : inventaire des noms contenant `Detail`, `Info`, `Data`, `Manager`, `Helper`, `Util(s)`, `Handler`, `Processor`, `Hub`, `Misc`, `Common` ; règle ast-grep en warning ; renommages par lots.
- [ ] **`secure-recorder`, nommage temps 2** : `Session` → `EncryptedRecordingSession`, `Pipeline` → `EncryptedCaptureLoop`, `EncryptionStream` → `EncryptedFileWriter`, `StreamDecryptionManager` → `EncryptedFileReader`, `KeyManager` → `RecordingKeyStore`, `RecordingTimer` → `RecordingStopwatch`, fusion `State` + `RecorderState`, suppression des suffixes `*Interface` / `*Protocol` (plan du 21/11). Réduire la couche TS (`ErrorNormalizer`) ; supprimer `build/` suivi et `verification.txt` s'ils sont obsolètes.
- [ ] Dépendances sans import : `@react-native-async-storage/async-storage`, `@react-native-community/datetimepicker`, `msw`, `json-server` et les scripts de mock inutilisés, `@react-native-vector-icons/material-design-icons` ; dépendances utilisées mais non déclarées (`expo-updates`, `metro-config`, plugins babel). `babel-jest` 29 avec Jest 30.
- [ ] Remplacements : `mathjs` → opérations sur `Float32Array` (dédupliquer `Biocode.similarityTo` / `VectorProjection.cosineSimilarity`) · `uuid` + `react-native-get-random-values` → `crypto.randomUUID` de quick-crypto · `lodash` (1 usage) → natif · `dayjs` → millisecondes + `Intl` · un seul paradigme de formulaire · `typesafe-i18n` → dictionnaire typé. `PermissionManager` de `secure-recorder` → API de permission d'`expo-audio`.
- [ ] `docs/api-generation.md` décrit encore OpenAPI-Generator ; le script utilise `@hey-api/openapi-ts`.
- [ ] `src/Util/` (`ErrorMessage`, `EventLoop`, `Timer`) : rattacher à des classes de domaine.
- [ ] Exceptions : suffixes mélangés (`*Error`, `*Exception`, `EncounterNotFound`) ; regrouper celles référencées une seule fois. Lot DI : normalisation de l'injection de dépendances (`Container`, résidus d'instanciation interne).
- [ ] Purger les mentions ONNX et Parakeet restantes des commentaires, fixtures et docs actives.
- [ ] Bumps : `lucide-react-native` 0.575 → 1.x · `uuid` 13 → 14 · agent-device à jour.
- [ ] Conversion int16 → float32 dans le natif plutôt qu'en JS.
- [ ] Builds : tester les prebuilts SDK 58 · décision CNG (prebuild à chaque build) ou dossiers natifs versionnés tenus alignés sur `app.json` par une vérification automatique.
- [ ] iOS : `NSPhotoLibraryUsageDescription` sans usage réel (à retirer) · `PrivacyInfo.xcprivacy` est manuel, à protéger de tout prebuild `--clean` · `UIViewControllerBasedStatusBarAppearance` (false dans le repo, true au prebuild) à trancher.
- [ ] E2E : un dossier de run vide apparaît au relancement de l'app pendant un scénario (reprise automatique de l'état de la carte ?).
- [ ] Scripts `preios` et `clean:metro` redondants.
- [ ] Tests natifs : `SecureRecorderModuleTests.swift` exclu du package · 7 skips Keychain · AndroidKeyStore matériel à couvrir par un test instrumenté.

---

## 6. Après la V1

Ne pas les démarrer avant la validation V1.

- **Anonymisation** (NER) : OpenMed-PII-French, GLiNER-PII, `privacyFilter`.
- **Incognito** : définition à terminer ; hors V1.
- **Sauvegarde et restauration entre appareils** : `docs/BACKUP_RESTORE.md`. Premier candidat à un coût récurrent.
- **Correction du texte après ASR** (lexique médical, grammaire) : uniquement en local.
- **Bench sur parc d'appareils** : `docs/bench.md`.
- **Optimisations** : encodeur CoreML sur iOS · GPU / NPU quand disponible · pipelining entre segments · packing de fenêtres (−19 % mesuré, après WER).

---

## 7. Vision (hors périmètre du développement immédiat)

- **« Verify, Don't Trust »** : code client open source, preuves vérifiables, jamais d'enrichissement spéculatif.
- **Gratuité** : pas d'infrastructure à payer, donc pas d'abonnement.
- **SCIC** : réserves impartageables, gouvernance en trois collèges (salariés, scientifiques avec veto moral, utilisateurs bêta-testeurs).
- **Neutralité clinique** : l'app mesure et signale des changements ; elle ne diagnostique pas. Le sentiment est hors périmètre.
- **Écartés** : Parakeet-TDT · Voxtral · Canary · `react-native-sherpa-onnx` · ONNX Runtime · Vulkan et NPU sur Android · Argent (remplacé par agent-device).
