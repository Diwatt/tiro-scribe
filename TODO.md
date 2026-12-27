# TODO — Tiro Scribe : plan de développement

> **Mis à jour le 27/12/2026** (`dev` `516a84da`). Réécrit le 11/11 à la suite de `docs/archive/AUDIT.md` ; l'ancien TODO (journal détaillé, chiffres de bench, pièges device, comptes rendus) est conservé dans `docs/archive/TODO-2026-11-11.md`.
>
> **Ce fichier ne contient que ce qui reste à faire.** Un item terminé est supprimé ; son compte rendu va dans le commit ou dans la doc concernée.
>
> **Sources compagnes :** roadmap V1 `docs/V1_ROADMAP.md` · UI V1 `docs/DESIGN.md` · architecture `docs/app_design_architecture.md` · moteur d'inférence `docs/inference-stack-executorch.md` · build `docs/build-and-compilation-guide.md` · boot protégé `docs/AUTH_GATED_BOOT.md` · E2E `docs/plan-e2e-fake-mic.md` · nommage `docs/plan-nommage-inference-pipeline.md`.
>
> **Règle de livraison :** l'agent prépare, l'utilisateur exécute. Aucun commit, push ou action sortante sans « go » explicite dans la conversation courante. Un seul agent à la fois sur le repo, l'émulateur et Metro.
>
> **[ARBITRAGE]** = décision non prise ; ne pas coder au-delà.

---

## 1. État au 27/12/2026 (`dev` `516a84da`)

- **Santé :** tsc 0 erreur · Jest **442 suites / 3 656 verts (1 skip)** · naming:check 0 erreur (350 warnings en cours de migration) — relevés le 27/12 sur `dev` ; `proof:bundle` vert et suite E2E 6/6 (Android et iOS) au dernier run complet du 05/12. Passe 2 de vérification sur iPad Pro 11" (`iPad8,10`, iPadOS 27.2.1) le 27/12.
- **Bouclé depuis le 10/12 :**
  - **J5 — prosodie** : `ProsodyStep` (CREPE + DSP `tiro-dsp` 2.2.0), métriques par tour, comparaison à l'habitude du patient, onglet Voix ; `VoiceHistoryLoader` et écran « Sa voix au fil des séances » (PR #12).
  - **J6 (1/2) — résumé de séance** : `EncounterSummaryStep` (`encounter-summary@2.2.0`, Map-Reduce par blocs, Gemma 4 E2B), à la demande depuis la séance, onglet Résumé, mini-résumé de la fiche sujet, export.
  - **UI V1 complète** : `docs/DESIGN.md` §1, §2.1–§2.5 et §3 (PR #4 à #12) — avant la séance, export, suivi de l'analyse + confirmation du sujet, modèles, historique vocal, déverrouillage biométrie-first, police Parisienne.
  - **PatientMatcher v2** : CAM++ 250f (`speaker-campp@1.2.0`), seuils calibrés **0,82 / 0,15 / 0,55 / 0,05**, biocode cumulé pondéré L2 par poids de parole (`Patient.mergeBiocode`), `biocodeModelVersion` versionné, sujets provisoires + confirmation (`isConfirmed`, `suggestedPatientId`), `reassignPatientAndPruneProvisional` (PR #3 et #9) ; fix MikroORM `unsetIdentity` (PR #11).
  - **J4.0 — socle LLM ExecuTorch** : `LlmRunner` (RNE 1.0.0, génération sur worker natif via `executeAsync`), `LlmChatTemplate`, catalogue `llm` (Gemma 4 E2B). Arbitrage des locuteurs abandonné (pivot acoustique CAM++).
  - **Modèles et runtime** : Silero VAD v6.3, CAM++ `campp-250f`, CREPE seuil voisé 0,5 ; `AsrEngine` : Whisper turbo `8da8w-v2` par défaut, moteur Parakeet-ultra derrière le contrat (bascule DevConsole) ; Throttle AIMD + télémétrie JSONL.
  - **Catalogue** : `pitch/config.yaml` mis à jour sur Hugging Face (hash `91360bf0…`, 142 octets, seuil voisé 0,5) et dans `src/Api/mocks/inference-models.json` ; **le backend réel (`https://api.tiro.com`, `EXPO_PUBLIC_API_BASE_URL`) reste à aligner** — injoignable le 27/12 (DNS non résolu), la mise à jour backend est encore à déployer.
  - **CI** : `secure-recorder.yml` restreint aux chemins natifs (PR #13) ; `ci.yml` lance `type-check` et `naming:check`.
- **Bouclé depuis le 23/11** : diarisation, Throttle v1, collation A1/A2, live B1/B2, lot B offline-first — détail dans `docs/V1_ROADMAP.md` § 1 et l'historique git.
- **Petits sujets ouverts (à ne pas perdre)** : Cooling § 10.5 batterie 20–50 % (bande à encadrer) · lots de renommage restants `Exception/` et normalisation DI (§ 5) · option UI « deux doutes distincts » (chevauchement bi-voix vs voix ambiguë, repoussée de l'autopsie du 04/12) · réaligner sur l'état du 27/12 `docs/app_design_architecture.md` § 9 et le triage de `docs/prosody-missing.md`.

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
| **Séquentialité mémoire** (10/12) | Un seul modèle lourd à la fois : `ModelCache.freeExcept` + `JobResourcePreparer`. `asr` et `llm` ne cohabitent jamais ; le résumé LLM tourne avec `llm` seul, puis `embedding` déchargera le LLM. |
| **Cycle de l'audio** (11/11, précisé 10/12, livré) | L'analyse est **un seul run** composé de plusieurs passes. L'audio n'existe jamais en clair sur disque : déchiffré en RAM, bloc par bloc. **Il est détruit par `AudioDestroyer` dès que `StepGraph.isAudioConsumed` est vrai** (tous les steps qui exigent l'audio terminés : après `ProsodyStep`), déclenché par `EncounterFinalizer.destroyIfReleased` ; aucun step ultérieur ne relit le PCM. Pas de lecture audio, pas d'option de conservation. |
| **Interchangeabilité** (28/10) | Aucune fidélité à un modèle. Dimensions, sample rate et paramètres lus depuis la config du modèle actif. Changer de modèle de locuteur impose de recalibrer les biocodes. |
| **ASR** (10/11, intégré 23/11, paliers 10/12, 24/12) | **Whisper large-v3-turbo** int8 8da8w-v2 (encode 664 Mo + state 440 Mo) sur ≥ 6 Go ; **int4 `8da4w`** (~500–700 Mo) sur 4 Go. Parakeet abandonné le 22/11, puis **moteur Parakeet-ultra `asr-parakeet-ultra-int8`** ajouté le 24/12 derrière le contrat `AsrEngine` (bascule par la DevConsole, jamais défaut sans mesure). Plan B : whisper-small du catalogue `react-native-executorch`. |
| **LLM** (10/12, livré) | Runtime `createLLMRunner` (RNE 1.0.0, API impérative hors React, génération sur worker natif `executeAsync`). **Gemma 4 E2B `8da4w`** est le seul `llm` du catalogue (livré pour `EncounterSummaryStep`) ; palier 4 Go à choisir (Qwen 3 1.7B / LFM 2.5 1.2B) ; Gemma 4 E2B : ~2,8 B de tables PLE et prefill communautaire souvent limité à 512 tokens → export `.pte` maison si nécessaire. Aucune réécriture de texte : garde-fou déterministe. |
| **Limite ASR connue** (13/11) | Les passages où **deux personnes parlent en même temps** produisent des erreurs. Limite acceptée pour la V1 : ces passages doivent rester signalables (M4). Convention de vérité terrain : `[?]` = inaudible, `[mot ?]` = douteux (overlap), exclus du scoring. |
| **Correction LLM** (13/11, écartée 13/12) | Post-correction LLM du transcript **écartée de la V1** (latence, gain incertain au regard des étapes DSP) ; aucune réécriture de texte. |
| **Validation d'un modèle** (10/11) | Tout modèle et toute variante quantifiée sont mesurés **sur les fixtures du domaine et sur le runtime cible** avant intégration. |
| **Langue ASR** (14/11) | Toujours imposée au moteur. Langue par défaut sur le thérapeute, langue sur chaque encounter (modifiable) ; la changer après transcription relance la transcription après confirmation. |
| **Renommages vs données persistées** (15/11) | Pas de migration de données avant la release (aucune donnée à conserver). Les valeurs persistées (statuts, libellés) ne changent qu'avec une vérification explicite. |
| **Lecture de l'audio** (06/11) | Pull itératif : `openDecryptedStream(path)` → `readNext()` / `close()`. |
| **Autres modèles** (27/12) | Locuteur : CAM++ `campp-250f` (512-d) · VAD : Silero v6.3 · Pitch : CREPE tiny (seuil voisé 0,5, DSP `tiro-dsp` 2.2.0) · LLM : Gemma 4 E2B `8da4w`. |
| **Biocode et identité patient** (28/10, précisé 27/12) | `Biocode = ProjectionMatrix × SpeakerVector`, matching par cosinus. **`PatientMatcher` v2 (CAM++ 250f)** : attache automatique si similarité ≥ **0,82** et marge ≥ **0,15** ; zone grise si le meilleur candidat ≥ **0,55** et marge ≥ **0,05** (sujet provisoire + candidat suggéré à confirmer) ; sinon nouveau sujet provisoire. Biocode cumulé **pondéré L2** par poids de parole (`Patient.mergeBiocode`), `biocodeModelVersion` versionné. Revalidation terrain (10–20 séances réelles même salle / même micro) à faire (M4). |
| **Nommage des sujets** (27/12, à livrer) | Pseudonyme numéroté (« Sujet N », rang de création) partout ; nom symbolique optionnel `Patient.memorableLabel` (2–4 mots, motif narratif non identifiant) proposé par le LLM local dès la 1ʳᵉ séance ; couleur et `displayRank` inchangés (`docs/DESIGN.md` §2.6). |
| **Anonymisation PII** (27/12, à faire) | Chantier à part, après J6 embeddings : NER cohérent par patient, modèle **`.pte` ExecuTorch exclusivement (zéro ONNX Runtime)**, `PatientEntityAlias` chiffré en SQLCipher, compteurs monotones par `(patientId, category)` fusionnés à la réattribution, toutes entités PII (personnes, lieux, organisations, dates exactes, contacts, identifiants). Branche ensuite le masquage des noms propres de `ExportSheet` (`docs/DESIGN.md` §2.2). |
| **Scénario autonome *Métamorphose*** (27/12, à faire) | Pack de cinq lundis factices joué dans un build `Release` sur téléphone, hors DevConsole, sous le flag `EXPO_PUBLIC_SCENARIO_MODE=1` ; corpus : quatre séances d'un même invité sur des dates distinctes (`docs/V1_ROADMAP.md` § 8). |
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
| **Device physique** | `10.0.2.2` injoignable : `.env.local` avec l'IP LAN, puis redémarrer Metro (catalogue servi par `pnpm mock:server`). Sur iPad, l'app installée expire avec son provisioning : rebuild + réinstaller avant la passe. |
| **Page de 16 KB** | Bloquant pour Google Play (M6). |
| **Écran fiche après réattribution (27/12)** | Réassigner un sujet provisoire supprime le sujet : si sa fiche est restée dans la pile de navigation, le `Retour` affiche « La fiche du sujet n'a pas pu être chargée » (`PatientSheetState load failed`, `Patient not found`). Le nouvel écran d'identification doit `replace` vers la fiche cible (`docs/DESIGN.md` §2.6 B). |

---

## 4. Jalons

Ordre des prochains chantiers V1 : `docs/V1_ROADMAP.md` § 8. Ce tableau garde les chantiers transverses encore ouverts.

### M0 — Stabiliser

- [ ] **Évolution du schéma** (constat du 24/11) : une colonne `NOT NULL` ajoutée à `encounters` par la synchronisation additive (`schema.update()`) a fait reconstruire la table sur SQLite ; la reconstruction a échoué sur la base peuplée, laissé `encounters__temp_alter` orpheline, et **chaque déverrouillage échouait ensuite en silence** (« Tiro is locked », promesse non attrapée). Les tests partaient d'une base vide. Règles : toute modification d'une table existante passe par une migration versionnée (`SchemaMigrator`) ; un test échoue si le schéma des entités diverge du schéma obtenu par les migrations ; les migrations sont testées sur une base peuplée ; décider le retrait de la synchronisation additive (avant M6).
- [ ] **Course sur la connexion SQLite** (constat du 24/11, non reproduit le 25/11) : « Transaction is already committed » (kysely) au lancement d'un scénario, à froid, sur Android. Cause de fond identifiée le 25/11 : une seule connexion kysely-expo, un `EntityManager` global, et plusieurs écrivains lancés sans attente (boot du pipeline pendant que l'UI post-unlock écrit, `markRecordingStopped()` qui relance le worker pendant que `stop()` écrit encore, reprises au premier plan ou après installation). Reproduire l'entrelacement dans un test jest, puis sérialiser les transactions.
- [ ] **Dépôt** : supprimer les vestiges ONNX Parakeet du dépôt HF (`asr/{en,low,mid,high,multi}`).

### M1 — Qualité et performance de l'ASR

- [ ] **[ARBITRAGE] Seuils go / no-go avant de mesurer** : taille téléchargée, pic RSS, WER sur fixtures du domaine, RTF, sur Pixel 10a et sur un iPhone physique. En cas d'échec : plan B.
- [ ] **Mesures device** (Pixel 10a, puis iPhone) : RTF sur fenêtres pleines, pic mémoire, chargement à froid, podcast complet, sonde de gel JS (`metrics.jsonl`). Le gel du thread JS pendant Whisper est résolu (`executeAsync` natif, validé Pixel 10a et iPad physique le 18/12/2026).
- [ ] **Écart ASR iOS / Android** (constat du 25/11) : même `.pte`, mêmes fenêtres au bit près, sortie déterministe sur chaque plateforme, mais textes différents (simulateur iOS : 13,2 % de WER contre la vérité humaine sur l'extrait, Android 10,7 %). Le nombre de threads n'y est pour rien (testé à 4 et 6). Cause probable : les builds ExecuTorch / XNNPACK embarqués par `react-native-executorch` diffèrent entre plateformes (noyaux de quantification dynamique). Échantillon trop petit (203 mots) pour conclure : mesurer sur le podcast complet et la référence continue, **sur un iPhone physique** (le simulateur exécute une autre tranche du binaire). Si l'écart se confirme : versions et options de build par plateforme, question aux mainteneurs RNE.
- [ ] **T1 — reste** : concordance Mac et WER device en décodage libre contre la référence continue (144 phrases ; la correction de la référence est à faire côté F.).
- [ ] Instrumenter la mémoire native par programme (gels de l'émulateur sur les runs longs, fuite suspectée).
- [ ] Piste int4 : la version int8-int4 turbo de `larryliu0820` dans notre harnais WER ; si elle tient (~2 pts de notre int8), reprendre sa recette pour nos exports (~500 Mo au lieu de 1,1 Go) — **devient le défaut du palier 4 Go** (cf. `docs/V1_ROADMAP.md` § 2.2).
- [ ] Quantifier l'embedding des tokens du décodeur (vérifier le doublon avec `proj_out`) : ~200 Mo de moins.
- [ ] Piste PT2E statique calibrée (cos 0,997 en eager vs 0,980 pour 8da8w-pc) : à juger sur le WER.
- [ ] Issue `react-native-executorch` : Whisper turbo au catalogue ? exposer `share_memory_arenas` dans `loadModel` (l'utilisateur s'en charge).
- [ ] Gardes anti-boucle : pistes (relance depuis le dernier timestamp fiable ; texte daté au-delà de la dernière parole VAD) à n'activer que si les données le justifient ; seuil actuel à revalider sur la référence continue et des enregistrements cliniques.
- [ ] Réévaluer la sélection de l'ASR par device (échelle de modèles, repli) à la lumière de la taille de turbo.
- [ ] **Moteur Parakeet-ultra** (ajouté le 24/12 derrière le contrat `AsrEngine`, `.pte` au catalogue, bascule DevConsole) : le mesurer face à Whisper sur les fixtures (WER, RTF, mémoire) ou le retirer — pas de moteur non mesuré.

### M2 — App utilisable de bout en bout

*Sortie : une séance enregistrée au micro s'affiche transcrite, fiche et accueil sur données réelles, sans DevConsole, téléchargements maîtrisés.*

- [ ] **Organisation de `src/Screen`** : un seul sens pour le suffixe `Screen` (une page = une route), branchement de l'état dans les routes `app/`, écrans purs (props seules, story) dans `src/Screen`, un dossier par fonctionnalité contenant ses parties, ses modèles d'affichage et son presenter (fin du fourre-tout `Display/`), `XScreenDisplay` → `XPresenter`, doublons et wrappers supprimés.
- [ ] **File « À transcrire »** : la durée restante (`remainingMinutes`, aucune estimation côté pipeline) et le bouton « Reprendre » d'une séance interrompue (`onResume`, aucune relance à la demande d'une séance). Les deux props existent sur `QueueScreen`, la route `app/main/queue.tsx` ne les passe pas.
- [ ] **[ARBITRAGE] Catalogue sans serveur et authentifié** : aujourd'hui servi par un mock HTTP en LAN non authentifié, alors que ses hashes décident quel binaire d'inférence s'exécute. Pistes : catalogue embarqué et mis à jour avec l'app · fichier statique hébergé sur HF (HTTPS) et **signé** (clé publique embarquée). Puis rendre `EXPO_PUBLIC_API_BASE_URL` non obligatoire et retirer le mock du chemin de release. **À déployer : le backend réel (`api.tiro.com`) doit servir `pitch/config.yaml` à jour (`91360bf0…`, 142 octets) comme HF et le mock.**
- [ ] **Traçabilité** : ajouter l'empreinte du fichier (sha256 du catalogue) au stamp `id@version` des transcriptions.
- [ ] Évaluer l'embarquement de Silero et CAM++ en assets pour ne télécharger que l'ASR.
- [ ] Décider du sort de `/profile-attributes`.
- [ ] **Décision UI** : l'enregistrement pendant le téléchargement des modèles (`isRecordDisabled={isDownloading}` vs « Vous pouvez déjà enregistrer », `docs/DESIGN.md` §2.4).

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

### M4 — Locuteurs

- [ ] **Revalidation terrain `PatientMatcher` v2** : 10–20 séances réelles, même salle / même micro — confirmer (ou corriger) les seuils calibrés sur CAM++ 250f (0,82 / 0,15 / 0,55 / 0,05, cumul pondéré L2).
- [ ] E2E : tous les tours labellisés et cohérents sur le podcast (mono-voix) ; exactitude réelle sur une fixture à deux voix (locale, jamais clinique) en bench DevConsole.
- [ ] Contrôle de qualité du calibrage à l'onboarding.
- [ ] Imposteurs multi-thérapeutes dans le harnais de calibration.
- [ ] **Recalibrage vocal après onboarding** : le thérapeute persisté garde son biocode à vie, sans chemin de re-capture. Deux motifs : biocodes dégradés stockés avant le contrôle qualité (installations passées, captures émulateur bypassées), voix qui dérive dans le temps (maladie, âge) — les scores de matching se dégradent sans erreur visible. Chemin naturel : action « recalibrer la voix » dans un écran de réglages (recapture + `setBiocode`, pattern `TherapistSeeder.seedFromRecording`).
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

### M7 — Pipeline V1 : état et prochains chantiers

*Roadmap détaillée, invariants matériels et critères : `docs/V1_ROADMAP.md` § 1 et § 8. Mesures J1-J3 : `docs/LIVE_PIPELINE.md`. Design du graphe : `docs/plan-pipeline-live-differe.md`. Spécifications : `docs/plan-prosodie-j5.md` (J5), `docs/EMBEDDINGS.md` (J6).*

**Ordre canonique post-séance (livré)** : capture live → `vad` / `segmenting` → `asr` → diarisation + `speaker-attribution` → `prosody` → `AudioDestroyer` (dès `StepGraph.isAudioConsumed`, déclenché par `EncounterFinalizer`) → `encounter-summary` (à la demande). `embedding-index` reste à ajouter à `StepKey`.

**Qualité du transcript — ordre acté 13/12** : (1) normalisation DSP pré-ASR + fenêtrage et gardes anti-boucle → (2) J3.2 témoin chirurgical → (3) débruitage ML conditionnel par SNR, seulement si les mesures sur fixtures le justifient. La post-correction LLM est écartée de la V1 (latence, gain incertain).

**Livrés (détail `docs/V1_ROADMAP.md` § 1)** : J1, J2, J3.1, J4.0 (socle LLM ; arbitrage des locuteurs abandonné, pivot acoustique CAM++), J5 (prosodie + historique vocal), J6 — résumé de séance (`EncounterSummaryStep`), UI V1 complète (`docs/DESIGN.md` §1, §2.1–§2.5, §3), `PatientMatcher` v2.

**Restes des jalons livrés**

- [ ] **J2 — reste** : équivalence live / relecture < 5 ms par borne, suppression du pass Défaut, verrou 10 min.
- [ ] **J3.2 — Fusion des signaux** : tranché le 13/12 en mode **témoin chirurgical** — `EncounterCollator` en détecteur d'anomalies (trou / divergence forte → retry ciblé ou marquage incertain), jamais en fusion mot-à-mot ; repli transparent sur les appareils sans STT natif (A12Z, Android API 31–32). Les tranches A (collation) et B (live) sont faites.
- [ ] **J5 — reste** : écarts de `docs/prosody-missing.md` (§3 à §8) et lots 2/4 de la refonte J5.2-R (`docs/archive/plan_de_refonte_prosodie_baseline_j5_2_r.md`).

**Prochains chantiers (alignés sur `docs/V1_ROADMAP.md` § 8)**

- [ ] **1. Bloc Accueil + écran d'identification et nommage symbolique** (`docs/DESIGN.md` §2.6) : bloc ocre « Nouveau sujet à identifier » sur `HomeScreen` (date, 1ʳᵉ ligne du résumé, candidat proche, « Identifier ») + variante douce pour nommer le premier sujet ; écran `VoiceIdentificationScreen` (`/main/identify/[encounterId]`) en 3 zones — rappel de la séance (résumé), association (« C'est [Sujet] » / « Choisir un autre sujet… » → `reassignPatientAndPruneProvisional` + **retour propre vers la fiche cible**, jamais vers la fiche supprimée du provisoire), nouveau sujet (3 noms symboliques proposés par le LLM local dès la 1ʳᵉ séance, régénération, champ libre, `Patient.memorableLabel`, couleur et `displayRank` inchangés, « Garder Sujet N »).
- [ ] **2. Pack scénario autonome *Métamorphose* en build `Release` téléphone** : cinq lundis factices, hors DevConsole, sous le flag `EXPO_PUBLIC_SCENARIO_MODE=1` ; corpus : quatre séances d'un même invité sur des dates distinctes.
- [ ] **3. J6 — Embeddings & RAG local** (`docs/EMBEDDINGS.md`, non démarré) : jeu d'évaluation recall@k (corpus *Métamorphose*), capability `embedding`, `TranscriptChunk` + FTS5, `EmbeddingIndexStep`, `searchTopK` / `searchEvolution`, synthèses longitudinales, résumé comparé.
- [ ] **4. NER / Anonymisation PII cohérente par patient** : modèle `.pte` ExecuTorch **exclusivement** (zéro ONNX Runtime), `PatientEntityAlias` chiffré en SQLCipher, compteurs monotones par `(patientId, category)` fusionnés à la réattribution, toutes entités PII (personnes, lieux, organisations, dates exactes, contacts, identifiants) ; branche le masquage des noms propres de `ExportSheet` (`docs/DESIGN.md` §2.2).

**Transverse V1**

- [ ] **iOS iPhone SE 3** : `SpeechTranscriber`, limites `jetsam` 4 Go (Whisper `int4`, LLM palier 4 Go, MLX), reprise après kill.
- [ ] **UI & workflow (restes)** : correction manuelle locuteur/mot en 1 tap avec recalcul prosodie depuis les métriques persistées ; durée restante / « Reprendre » sur `QueueScreen` ; masquage des noms propres (`ExportSheet`, après le NER cohérent) ; notes praticien + vue comparée ; recherche RAG ; onboarding adapté au palier RAM.
- [ ] **Endurance** : séances 30–60 min, interruptions OS, reprise après kill, thermique/batterie.

---

## 5. Hygiène (au fil de l'eau, jamais bloquant)

- [ ] **Code mort** : knip en devDependency avec une config qui connaît expo-router, Storybook, jest et les workspaces (`pnpm deadcode`) ; rapport, puis décision fichier par fichier.
- [ ] **Mots vides** : inventaire des noms contenant `Detail`, `Info`, `Data`, `Manager`, `Helper`, `Util(s)`, `Handler`, `Processor`, `Hub`, `Misc`, `Common` ; règle ast-grep en warning ; renommages par lots.
- [ ] **`secure-recorder`, nommage temps 2** : `Session` → `EncryptedRecordingSession`, `Pipeline` → `EncryptedCaptureLoop`, `EncryptionStream` → `EncryptedFileWriter`, `StreamDecryptionManager` → `EncryptedFileReader`, `KeyManager` → `RecordingKeyStore`, `RecordingTimer` → `RecordingStopwatch`, fusion `State` + `RecorderState`, suppression des suffixes `*Interface` / `*Protocol` (plan du 21/11). Réduire la couche TS (`ErrorNormalizer`) ; supprimer `build/` suivi et `verification.txt` s'ils sont obsolètes.
- [ ] Dépendances sans import : `@react-native-async-storage/async-storage`, `@react-native-community/datetimepicker`, `msw`, `@react-native-vector-icons/material-design-icons` ; dépendances utilisées mais non déclarées (`expo-updates`, `metro-config`, plugins babel). `babel-jest` 29 avec Jest 30.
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
- **Écartés** : Parakeet-TDT (ancien harnais) · Voxtral · Canary · `react-native-sherpa-onnx` · ONNX Runtime · Vulkan et NPU sur Android · Argent (remplacé par agent-device).
