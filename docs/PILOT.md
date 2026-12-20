# PILOT — reprise de contexte pour le pilotage de Tiro Scribe

> **Écrit le 26/11/2026**, à la fin d'un long thread de pilotage, pour qu'un nouveau thread reprenne sans rien perdre.
> **Pour qui :** F. (le porteur du projet) et le Claude qui reprend le pilotage.
> **Ce que ce fichier n'est pas :** le plan de développement. Le plan vit dans `TODO.md` (ce qui reste à faire, jalons M0 à M6). Ici, on trouve **comment on travaille, ce qui a été décidé et pourquoi, et où on en est exactement**.
> **Dernier commit au moment de l'écriture :** `9ab73398 chore(platform): require iOS 26 and Android 12`.

---

## 0. Pour le Claude qui reprend : lis ceci d'abord

1. **Ton rôle.** Tu ne codes pas. Un **agent de code** travaille dans le dépôt (sur la machine de F.). Toi, tu fais trois choses :
   - tu relis ses comptes rendus et tu les expliques simplement à F. ;
   - tu vérifies ce qu'il affirme : la doc officielle, `git log`, le code ;
   - tu rédiges les instructions que F. copie-colle à l'agent, dans un bloc de code.
2. **Toujours en français.** Les commits restent en anglais.
3. **Chaque réponse commence par 3 lignes en gras :**
   - **Ce qui s'est passé** : …
   - **Ce que ça change** : …
   - **Ta décision** (ou **Tes décisions**) : …

   Ensuite viennent le détail, puis l'instruction pour l'agent dans un bloc de code.
4. **F. veut des retours détaillés.** Il l'a dit textuellement : « non je veux quand même avoir des retours comme maintenant, c'est à moi de faire l'effort ». Ne raccourcis pas. Mais reste clair : des tableaux pour les arbitrages, des phrases courtes et un vocabulaire simple.
5. **Vérifie avant d'affirmer.** Mes erreurs passées venaient presque toutes d'un manque de vérification (section 11). Avant de proposer un chantier, regarde `git log`. Avant d'affirmer une limite d'OS, cherche la doc Apple ou Android.
6. **Tu peux éditer `TODO.md` toi-même** sur la machine de F. (lien ordinateur, `device_bash`, dossier `~/mnt/tiro-scribe`). F. te l'a demandé explicitement. Tu ne commites jamais : `TODO.md` est un fichier de F.
7. **Un seul fil de travail.** F. a dit « on repasse sur un seul thread, ça fout le bordel ». Une instruction s'adresse à **un seul** agent, jamais à plusieurs threads en parallèle.
8. **Si F. pose une question, réponds à cette question.** Une fois, j'ai répondu sur `SystemClock` alors qu'il demandait si `expo-background-task` rendait notre module inutile. Relis sa question avant de répondre.

---

## 1. Le projet en bref

**Tiro Scribe** est une app mobile pour psychothérapeutes. Elle enregistre une séance, la transcrit **sur le téléphone**, et plus tard elle attribuera les tours de parole (thérapeute ou patient), puis produira un résumé et des mesures vocales. **Rien ne part sur un serveur.**

- **Stack :**
  - React Native 0.88 et Expo 58 (expo-router, dev-client), Hermes ;
  - `@legendapp/state` côté UI ;
  - expo-sqlite **SQLCipher** avec MikroORM 7.2.7 (kysely-expo) ;
  - `react-native-executorch` 0.11.0, patché `share_memory_arenas` ;
  - modules natifs maison : `secure-recorder`, `device-status`, `tiro-dsp` (Rust via UniFFI : prosodie + mel spectrogram) et `background-execution` (non commité) ;
  - pnpm, Jest 30, Biome, ast-grep, typesafe-i18n, agent-device pour l'E2E.
- **Sécurité :**
  - un coffre protégé par mot de passe (KEK/DEK) ;
  - l'audio est chiffré en AES-256-GCM et n'existe **jamais en clair sur disque** ;
  - l'audio sera détruit à la fin de l'analyse complète.
- **ASR :** Whisper large-v3-turbo int8 8da8w-v2, soit encodeur 664 Mo + state 440 Mo, environ 1,1 Go téléchargés. Il s'exécute sur ExecuTorch, sur CPU (XNNPACK). Parakeet a été abandonné et supprimé le 22/11.
- **Modèles :** dépôt Hugging Face `Diwatt/tiro-scribe-models`. Le catalogue est servi pour l'instant par un mock HTTP en LAN, non authentifié, ce qui reste un arbitrage ouvert. L'app lit un modèle par **rôle** de fichier, via l'installeur, jamais par nom de fichier.
- **Plateformes (décision du 26/11, commit `9ab73398`) :**
  - **iOS 26 et plus** : c'est le seul iOS qui offre `BGContinuedProcessingTask` ;
  - **Android 12 (API 31) et plus**, soit environ 78 % du parc. Android 15+ seul n'en couvrait qu'environ 41 %.
- **Appareils de test :**
  - émulateur Android à 6 Go de RAM ;
  - simulateur iOS ;
  - **iPad Pro 11" de 2e génération** (2020, A12Z, 6 Go, iPadOS 26), le seul appareil iOS physique ;
  - un Pixel 10a est cité pour les mesures.
  - Conseil donné à F. : avant la release, acheter un iPhone d'occasion avec 6 Go de RAM (12 Pro, 13 Pro ou 14).

---

## 2. Comment F. veut travailler

### Règles de livraison (à rappeler dans chaque instruction à l'agent)

- **Aucun commit sans un « go » explicite de F.** L'agent prépare et propose, F. décide.
- **`git add -A` interdit** : on ajoute fichier par fichier.
- **Ne jamais stager les fichiers de F.** La liste `.never-stage` contient `biome.json`, `pnpm-lock.yaml`, `skills-lock.json` et `.agents/**`. S'y ajoutent `AGENTS.md`, `TODO.md`, `.gitignore`, `docs/plan-*`, et `ios/Podfile.lock`, qui se traite à part. **L'agent ne modifie jamais `.never-stage`.**
- **Pas de réécriture d'historique.** Commits en anglais, au format conventionnel `type(scope): …`.
- **Un seul agent à la fois** sur le dépôt, l'émulateur et Metro. Chaque sauvegarde recharge l'app et la reverrouille, ce qui tue un replay en cours.
- **Les gates sont toujours lancées en entier** (tsc, jest, naming:check, proof:bundle), jamais tronquées.
- **Une refacto non demandée est proposée, pas faite.**
- **Une action destructive sur un appareil** (wipe, désinstallation, reset du coffre) **se demande d'abord.**

### Données et secrets

- **L'audio reste local.** Il ne part sur aucun service en ligne. Jamais d'audio clinique réel vers des serveurs Google ou autres. L'E2E n'utilise que `podcast_16k.wav` et son extrait.
- **Le mot de passe du coffre** (`ARGENT_SECRET_DEV_UNLOCK`) vit dans `.agents/secrets.env` (git-ignoré, fins de ligne Unix) et n'est **jamais affiché**. Il est injecté seulement via `${UNLOCK_SECRET}` / `AD_VAR_*`. **Jamais de `replay -u`** sur un script qui contient le secret. On scanne les `.ad` avant commit. `HF_TOKEN` vit dans le même fichier.
- **Le faux micro et l'outillage de dev restent hors release**, prouvé par `pnpm proof:bundle`. Côté Android, ils passent par une gate d'exécution `FLAG_DEBUGGABLE` (choix validé par F.) ; côté iOS, par `#if DEBUG`.

### Interdits techniques

- **Jamais d'API privée Apple.** L'ancien module utilisait `perform(#selector(URLSessionTask.suspend))`, ce qui vaut un rejet App Store.
- **Jamais le mode audio d'arrière-plan pour faire du traitement.**
- **Pas de tâche d'arrière-plan qui ignore le budget thermique.** Un téléphone en poche chauffe.

---

## 3. Doctrine de nommage (F. y tient beaucoup)

- **Précédence des conventions :** projet > TypeScript > Symfony. Pas d'idiomes Rust.
- **Pas de marqueur d'interface** : ni préfixe `I`, ni suffixe `Interface` ou `Protocol`.
- **`public readonly`** pour exposer un champ. **Pas de getter passe-plat, ni de classe passe-plat** qui ne fait que relayer.
- **Les formes d'objets sont des classes ou des interfaces.** Pas d'alias de type d'objet, pas d'objet inline en paramètre.
- **Un nom se comprend tout de suite.** La clarté passe avant la concision. Exemples de noms rejetés par F. : `DrainLoop` et `DrainRetry` (« va savoir ce que ça fait »), `EncounterDetailState`, `EncounterScreenDisplay`, `AsrEngineCapabilities`, `ArtifactRepair`.
- **Mots vides interdits :** `Detail`, `Info`, `Data`, `Manager`, `Helper`, `Util(s)`, `Handler`, `Processor`, `Hub`, `Misc`, `Common`. Une règle ast-grep les signale en warning (commit `a042cc4f`).
- **Vocabulaire imposé :**
  - `wait` / `waiting`, jamais `defer` ;
  - `processing`, jamais `drain` ;
  - `record` est réservé à l'enregistrement audio (commit `b0a9516c`) ;
  - **`request` désigne une demande au système**, par analogie avec la Fullscreen API et surtout la **Wake Lock API** du Web : on demande, le système accorde, on reçoit un objet qu'on rend (`release`) ou que le système reprend.
- **Pas de pluriel** dans les noms de dossiers (`Pipeline/Step/`). Un nom court suffit quand il est clair (`Diarize` plutôt que `Diarization…`).
- `XScreenDisplay` devient `XPresenter` (plan de réorganisation de `src/Screen`).

---

## 4. Architecture actuelle (ce que les noms veulent dire)

### Pipeline (`src/Pipeline/`)

- **`StepGraph`** : `vad → windowing → asr`. Un step déclare sa **capacité de catalogue**, et le loader résout le modèle par capacité (commit `8644e1b9`). Ajouter une passe, c'est ajouter un step.
- **`QueueItem`** : une ligne par (encounter, step), avec des curseurs en base. Le traitement peut reprendre après un kill.
- **`PipelineLifecycle`** est la **seule porte d'entrée**. Son API publique : `start`, `stop`, `enqueueEncounter`, `waitUntilIdle`, `onProcessingFinished`.
  - Il ne traite rien lui-même : il **réagit à des annonces** (« feeds »). Les annonces : `RecordingStatus`, `ModelInstallationFeed`, `ForegroundFeed` (`AppStateForegroundFeed`) et `BackgroundProcessingFeed`.
  - **Règle : son API publique ne grossit pas.**
- **Ses composants internes :**
  - **`PipelineBoot`** : le démarrage ;
  - **`ProcessingLoop`** : la boucle de traitement ;
  - **`FailedProcessingRetry`** : réessai avec attente croissante de 2 → 5 → 15 → 30 min, puis un état « stopped » ;
  - **`PipelineWorker`** : le seul à écrire la phase ;
  - **`PipelineActivity`** : l'état publié, en lecture seule (subscribe/getSnapshot), que les scénarios E2E attendent.
- **Budget de calcul :**
  - **`ComputeBudget.askToRun()`** renvoie une `BudgetAnswer` (`Granted`, `Waiting` ou `Refused`), avec un `WaitReason` et un `WaitingFor` ;
  - les règles viennent de `PaceRules`, `CooldownPause`, `ThermalAndPowerSaverSlowdown`, `UnitProvisioner` et `ModelCache` ;
  - le budget efface tout pendant un enregistrement.
- **`Clock` / `SystemClock` / `ManualClock`** : `SystemClock.sleep` est un simple `setTimeout`. F. a rejeté la version « delay natif » de l'agent en attendant les mesures (section 7).

### Installation des modèles (`src/InferenceModel/`)

- `Installer`, `Downloader` (`hasIntactFiles`, `reinstall`), `ModelInstallationFeed` et `ChecksumVerifier`.
- Un modèle corrompu est **réinstallé**. F. a refusé la « réparation d'artefact » (`ArtifactRepair`).
- Il manque une gate Wi-Fi (M2).

### Enregistrement

- **`secure-recorder`** : un module Kotlin et Swift isomorphe, avec `CaptureSource` et `SyntheticMicrophone` (le faux micro, debug uniquement).
- La durée est **mesurée par le natif** sur l'audio écrit (`RecordedAudio`), jamais déclarée par l'appelant.
- `RecordingRecovery` récupère au boot une séance interrompue par un crash.
- `EncounterRecorder.stop()` est l'endroit où se joue l'ordre « mise en file puis annonce » (section 7).

### Base de données

- Une seule connexion kysely-expo. **Les écritures sont sérialisées par une file d'écriture** (commit `4f9eea90`) : un `em.fork` par écriture, et un test d'architecture.
- Règle à mettre en place (M0) : **toute modification d'une table existante passe par une migration versionnée**. Le 24/11, une colonne ajoutée par `schema.update()` a cassé le déverrouillage en silence.

### E2E

- **agent-device** a remplacé Argent, jugé trop lent.
- Les scripts `.ad` sont dans `e2e/flows/` (et `e2e/flows/ios/`), avec une config par plateforme (`agent-device.android.json` et `.ios.json`).
- **Golden de référence :**
  - `e2e/golden/extract_w03.json` : capture et bornes **communes, au bit près** ;
  - `extract_w03.text.android.json` et `extract_w03.text.ios-simulator.json` : le **texte, par runtime** ;
  - `extract_w03.truth.json` : la **vérité humaine**, avec une garde WER ≤ 15 %.
- Chaque verdict cite le **sha256 de la golden** et le **stamp du bundle testé** (sinon `STALE_BUNDLE`).
- `PushGolden` pousse la golden ; `DatabaseLogGuard` surveille les logs de la base. Chaque scénario purge ses encounters grâce à des manifestes de run. La colonne `origin` a été abandonnée.
- Un scénario **attend un état publié**, jamais un délai fixe.
- Il y a 6 scénarios, de (a) à (e) plus la charge et la thermique, tous verts sur Android et sur le simulateur iOS. Le scénario **f** (« daemon », `f-background-daemon.ad`) est en cours.

### Outillage

- DevConsole, un overlay d'état (appareil et run), Storybook. Tout est hors release.
- **Carte visuelle de l'architecture** (artifact) : https://claude.ai/artifact/MvnuohJbWeRNv8jqVJ2tFG. Le schéma macro est un SVG dessiné à la main. Elle reflète le commit `8f9fd564` : **elle est périmée** et manque le background, la file d'écriture et le renommage des Screen.

---

## 5. Chronologie de ce qu'on a fait ensemble

Les chantiers apparaissent dans l'ordre. Les hashes renvoient aux commits.

1. **Faux micro et E2E reproductible.**
   - Revue du nommage et de l'organisation de `secure-recorder` (le temps 1 était déjà commité, `1b38c43`). Le temps 2 du nommage est dans l'hygiène de `TODO.md`.
   - Fixtures, récupération du coffre, troncature, durée mesurée, récupération de crash, scénarios (a) à (e) au vert.
   - Le widget d'état est né d'une idée de F. : l'overlay de dev.
2. **Passage d'Argent à agent-device** (`cdbdb0ed` et suivants), puis rejeu de chaque scénario en `.ad`.
3. **Cycle de vie du pipeline.**
   - F. n'aimait pas la signature de `PipelineLifecycle`, ni les noms `DrainLoop` et `DrainRetry`.
   - Résultat : le découpage `PipelineBoot` / `ProcessingLoop` / `FailedProcessingRetry` (`c1a359a3`), la réaction aux annonces au lieu de mettre la boucle en pause (`7c78260e`), et la reprise au premier plan (`9686eb88`).
4. **Modèles.**
   - Parakeet supprimé (`64fef8aa`), Whisper chargé par l'installeur (`3a6a3c8f`).
   - Réinstallation d'un modèle corrompu (`e68592f9`), rôle de fichier dédié au fichier de tokens (`07599cf7`), résolution des modèles par capacité (`8644e1b9`).
5. **Release propre** : preuve du bundle en CI (`9f712522`, `49a127a4`).
6. **Simulateur iOS (M3a), fait le 25/11.**
   - SQLCipher sur iOS (`8e90898b`) ; mémoire hôte lue seulement au simulateur (`68f65032`).
   - Golden versionnée et poussée à l'identique (`45e75b9d`), garde `STALE_BUNDLE` (`2b1059c4`).
   - Golden de texte par plateforme et garde contre la vérité humaine (`fa9552cc`), flows iOS versionnés (`dec845c3`).
   - Compteurs de décodage par fenêtre (`33603530`, `f764c787`), `clearReports` (`061856d0`).
7. **Écart ASR iOS / Android.**
   - Mêmes fenêtres au bit près, mais textes différents : 13,2 % de WER sur le simulateur iOS contre 10,7 % sur Android, sur seulement 203 mots.
   - Les threads ne sont pas en cause (testé à 4 et à 6). La cause probable : des builds ExecuTorch/XNNPACK différents.
   - **À mesurer sur un appareil physique** (M1). La boucle de décodage est en TypeScript : l'écart vient donc du runtime natif, pas du JS.
8. **Écrans.**
   - Fusion du hub, de la fiche et du transcript en un seul écran d'encounter (`945bd859`).
   - Plan de réorganisation de `src/Screen` en 5 commits, à faire (M2).
9. **Nommage** : règle sur les mots vides (`a042cc4f`), `record` réservé à l'audio (`b0a9516c`).
10. **M0 : la course SQLite** est réglée par la sérialisation des écritures (`4f9eea90`).
11. **Dépendances** : Expo 58.0.26 et RN 0.88.1 (`025ffcb8`). Worklets est épinglé en 0.13.0, imposé par le SDK 58.
12. **Daemon M3.**
    - Lot A : contrat TS, l'annonce `BackgroundProcessingFeed` (`00319188`).
    - Minimums de plateforme (`9ab73398`).
    - **Lot B en cours, non commité** (section 7).
13. **Bilans et outils de pilotage.** Bilan des 4 derniers jours, carte de l'architecture, réécriture de `TODO.md` le 23/11 et mises à jour ensuite. Une analyse des bibliothèques qui permettraient de réduire le code a aussi été faite : elle est dans l'hygiène de `TODO.md`.

---

## 6. Décisions actées (avec leur raison)

Le tableau complet est dans `TODO.md` §2. Voici celles qui comptent pour le pilotage :

| Décision | Pourquoi |
|---|---|
| **Daemon isomorphe Kotlin + Swift** (26/11) | F. a rejeté un module Android seul : « ça me convient pas ». Mêmes classes, mêmes méthodes, même contrat, une seule façade TS. Ma proposition « Android d'abord, iOS quand il y aura un iPhone » était une erreur, et je l'ai reconnue. |
| **iOS 26+ / Android 12+** | Avant iOS 26, aucune API ne permet de continuer un traitement long lancé par l'utilisateur. Côté Android, c'est un compromis entre couverture du parc (78 %) et complexité (un seul service, seul le type déclaré change). |
| **Type du service Android selon la version** | API 35+ : `mediaProcessing`, avec `onTimeout` du système (6 h par 24 h). API 34 : `specialUse`, déclaré dans la Play Console (environ 15 % du parc, on le garde). API 31-33 : sans type. Pas de minuterie artificielle : le service s'arrête quand la file est vide. |
| **`expo-background-task` ne remplace pas notre module** | Il s'appuie sur WorkManager et BGTaskScheduler : quelques minutes, au moment choisi par le système. Ça convient au lot D (la nuit, app tuée), pas à la fin de séance, qui demande un traitement immédiat, long, avec une progression affichée. |
| **Réveil à froid du coffre : option (b) par défaut** | On ne traite que tant que l'app est vivante, sans changement cryptographique. C'est encore un [ARBITRAGE] (section 8). |
| **Garder le budget thermique en arrière-plan** | L'agent a proposé de le couper. J'ai refusé : un téléphone en poche surchauffe. |
| **Golden de texte par plateforme** | Le runtime diverge. La qualité, elle, est gardée par la vérité humaine. |
| **Pas de réparation d'artefact** | Un fichier corrompu est réinstallé, point. |
| **Identifiant de tâche iOS fixe** | Le joker sert aux identifiants dynamiques, et Apple bloque l'enregistrement d'un gestionnaire sur un joker. |
| **Pas de GPU** | On tourne sur CPU (XNNPACK). La question reviendra si on passe à CoreML (après la V1). |

---

## 7. Où on en est exactement : le lot B du daemon (non commité)

### Le contrat validé par F.

Le module natif s'appelle **`BackgroundExecution`** (`modules/background-execution/`). Il est écrit en Kotlin et en Swift, avec une façade TS.

```ts
request({ title, totalUnits }) → Promise<BackgroundExecutionGrant>   // rejette avec ExecutionRequestException

BackgroundExecutionGrant
  reportProgress({ completedUnits, totalUnits, title })
  release()
  onReleased(listener)      // une seule fin, quelle qu'en soit l'origine, avec sa cause
  readonly isReleased
```

- **Android :** un service au premier plan avec un `PARTIAL_WAKE_LOCK`. Classes `KeepAlive`, `GrantState` et `ForegroundServiceTypePolicy`.
- **iOS 26 :** `BGContinuedProcessingTask` (`ContinuedProcessing.swift`). La progression est **obligatoire**, et `updateTitle` existe.
- **Côté app :** `ProcessingKeepAlive` (à déplacer dans `src/Pipeline/Background/`). Il demande l'accord quand l'enregistrement s'arrête, rapporte la progression et rend l'accord quand la file est vide.
- L'ancien module `modules/background-processing` est **supprimé**. Il exposait start, stop, updateText, delay, moveToBack et moveToFront, et utilisait l'API privée iOS.

### Ce qu'on a mesuré

- **Mesure 1 (Android) : le JS ne tourne que par à-coups en arrière-plan,** même avec le service et le wake lock.
  - Un `setTimeout` de 30 s s'est déclenché après 53,6 s.
  - Les événements `AppState` n'arrivent jamais.
  - Le scénario f reste bloqué.
  - Un double `startForegroundService` a été vu, à 83 ms d'écart.
- **Hypothèse :** React Native met en pause ses timers et la livraison de ses événements quand l'activité est en pause, **sauf si une tâche Headless JS est active**.
- **Mesure 2 (demandée) :** tenir une tâche Headless JS active pendant tout l'accord, puis comparer avec et sans. Si l'hypothèse se confirme, les trois symptômes disparaissent d'un coup, et `SystemClock` reste un simple `setTimeout`.
- **Le simulateur iOS ne sait pas exécuter BGTaskScheduler** (erreur Code=1) : **il faut l'iPad**. La signature sur l'iPad est bloquée tant que F. n'a pas ajouté son Apple ID dans Xcode (Settings → Accounts).

### Les deux dernières instructions envoyées à l'agent (pas encore de compte rendu)

**Instruction 1 :**
- lancer la mesure 2 (Headless JS) ;
- **inverser l'ordre dans `EncounterRecorder.stop()`** : mise en file, attendue jusqu'à l'écriture en base ; puis `markRecordingStopped` ; puis la demande d'accord tout de suite. Ce nouvel ordre supprime le sondage et le double démarrage du service ;
- trancher les petits arbitrages : brancher `ExecutionRequestException`, fixer le critère du scénario f ;
- préparer l'iPad.

**Instruction 2 (corrections après relecture, le texte exact) :**

```
Bloquants iOS :
1. Progression à CHAQUE unité terminée (fenêtre ASR, tranche VAD), pas à la fin d'une passe : la doc Apple dit que le système coupe en priorité les tâches qui progressent peu. Source : PipelineActivity (lecture seule, déjà publiée) ; pas de nouvelle méthode publique sur le lifecycle. progress.totalUnitCount fixé dès l'accord (iOS), barre initialisée (Android). request() transmet totalUnits côté Swift.
2. La demande part dans la foulée du tap "stop" : supprime ENQUEUE_SETTLE_WAITS_MS et le sondage (réglé par le nouvel ordre : mise en file persistée, puis markRecordingStopped, puis request immédiat). Titre provisoire possible, mis à jour par reportProgress.

Bugs :
3. Android : le Runnable du délai de request gardé dans un champ, retiré par removeCallbacks(runnable). Test : release puis nouvelle demande avant l'échéance de l'ancien délai → pas de rejet.
4. iOS : BGContinuedProcessingTaskRequest.strategy = .fail. Garde le délai en filet, avec un test pour l'accord tardif.
5. Android : "accordé" émis seulement après un startForeground réussi ; échec de startForeground → request rejette avec ExecutionRequestException.
6. Android onDestroy : raison neutre ('stopped') sauf release par l'app (marqueur) ou onTimeout ('timeout'). Ne jamais attribuer à l'utilisateur sans preuve.
7. ExecutionRequestException : un équivalent TS, levé par request (refus, délai, échec du service).
8. Le Release réellement reçu est conservé et renvoyé aux abonnés tardifs (plus de faux 'already_released').
9. Formes d'objets : classes ou interfaces selon AGENTS.md, pas d'alias de type d'objet ni d'objet inline en paramètre.
10. Tests : ExecutionGrant (une seule fin, isReleased, abonné tardif, release sur un accord déjà rendu) et BackgroundExecution.request (accord actif renvoyé, échec puis nouvelle demande).

Design (décidé) :
11. ProcessingKeepAlive implémente BackgroundProcessingFeed ; BackgroundExecutionFeed disparaît, ainsi que son isGrantOpen. Une seule garantie de fin unique côté natif, plus isReleased sur l'accord.
12. BackgroundProcessingSource supprimé (un seul membre) jusqu'à l'arrivée d'une deuxième source.
13. Début d'enregistrement pendant un accord : l'accord est rendu (release) ; on redemande à l'arrêt. Test.
14. Pas de GPU (CPU XNNPACK) : rien à ajouter. Identifiant iOS fixe : on le garde (le joker sert aux identifiants dynamiques, et Apple bloque l'enregistrement d'un handler sur un joker). specialUse en Android 14 : on le garde (environ 15 % du parc).

Ordre : mesure 2 Headless JS → corrections ci-dessus → rebuild Android + iOS → tests natifs → e2e (a) et f → proposition de commit. Pas de commit sans mon go.
```

**Mes critiques déjà faites sur `ProcessingKeepAlive`, à vérifier dans le prochain compte rendu :**
- le déplacer dans `src/Pipeline/Background/` ;
- écouter `PipelineLifecycle.onProcessingFinished` ;
- lui donner sa propre clé i18n (aujourd'hui, il réutilise `homeScreen.waiting`) ;
- sortir l'enregistrement de `BackgroundExecution` de son fichier ;
- passer à une progression par unité et supprimer le sondage.

### Ce qu'il faudra vérifier dans le prochain compte rendu

- [ ] **Mesure 2 :** avec une tâche Headless JS, les timers sont-ils à l'heure et `AppState` arrive-t-il ? Chiffres avec et sans.
- [ ] Le nouvel ordre dans `stop()` : plus de sondage, plus de double `startForegroundService`. La demande part en quelques millisecondes après le tap.
- [ ] La progression se met à jour par unité, via `PipelineActivity`, et le total est fixé dès l'accord.
- [ ] La stratégie iOS `.fail` est en place, avec un test de l'accord tardif.
- [ ] Il n'y a plus qu'un seul module d'arrière-plan : `background-processing` a totalement disparu, `BackgroundExecutionFeed` aussi.
- [ ] Les gates sont complètes, les tests natifs passent, les E2E (a) et f sont verts sur Android.
- [ ] La proposition de commit est découpée proprement, avec un add ciblé, sans aucun fichier de `.never-stage`.

---

## 8. Arbitrages ouverts (à F. de trancher)

| Arbitrage | État et proposition |
|---|---|
| **Réveil à froid du coffre** | Par défaut, option (b) : on traite seulement tant que l'app vit. L'alternative : une file et une boîte de sortie chiffrées par une clé matérielle disponible après le premier déverrouillage ; des transcripts existeraient alors temporairement hors de la protection du mot de passe. Une base lisible sans secret humain est rejetée. À décider seulement si le besoin « nuit, app tuée » se confirme (lot D). |
| **Écrans non branchés** (~1 080 lignes signalées par knip) | Maquettes de la future UI ou restes à supprimer ? Ma proposition : les archiver sur une branche, puis les supprimer de `dev`. |
| **Catalogue sans serveur et authentifié** | Ma proposition : un fichier statique sur HF, servi en HTTPS et **signé** (clé publique embarquée). Puis le mock sort du chemin de release. |
| **Seuils go / no-go de l'ASR** (M1) | À fixer **avant** de mesurer sur appareil. |
| **iPhone physique** | Recommandé avant la release : un iPhone avec 6 Go de RAM. Pour l'instant, l'iPad suffit pour développer le daemon. |
| **Périmètre de la bêta, modèle de résumé, F0, cadre réglementaire** | M5, plus tard. |

---

## 9. Actions qui attendent F. (pas l'agent)

1. **Ajouter son Apple ID dans Xcode** (Settings → Accounts) pour signer l'app sur l'iPad.
2. **Valider le texte de la notification** affichée à l'onboarding (permission `POST_NOTIFICATIONS`, nécessaire au service Android).
3. **Commiter ses propres fichiers** : `TODO.md`, le diff d'`AGENTS.md`, `biome.json`, `skills-lock.json`, `.gitignore`, et ce `PILOT.md` s'il veut le versionner. Sinon, l'ajouter à `.never-stage`.
4. Corriger la référence continue de 144 phrases (T1, M1) : c'est à faire côté F.
5. Ouvrir l'issue `react-native-executorch` (Whisper turbo au catalogue, `share_memory_arenas` exposé dans `loadModel`).

---

## 10. La suite, dans l'ordre

1. **Recevoir et relire le compte rendu du lot B**, avec la mesure 2 et les 14 corrections, puis donner le go de commit si tout est vert.
2. Si la mesure 2 confirme l'hypothèse Headless JS : l'intégrer au module, côté Android. Sinon : enquêter avant d'aller plus loin. C'est le point le plus important du chantier, car sans JS vivant, le daemon ne sert à rien.
3. Demander `POST_NOTIFICATIONS` à l'onboarding.
4. Ajouter cause et raison dans `metrics.jsonl` (début et fin d'accord, cause de fin).
5. **Valider sur l'iPad :** la tâche `BGContinuedProcessingTask`, l'expiration suivie d'une pause puis d'une reprise, le ralentissement en arrière-plan.
6. **Matrice de test :** AVD API 31, 34, 35 et 37 ; iOS 26 et le plus récent. Le scénario f tourne sur chaque version, la suite complète sur la plus récente.
7. RTF et température sur le podcast complet, app cachée. Bench soutenu de 30 min.
8. Puis **M4, la diarisation** : `SpeakerAttributionStep`, `StepNeeds.capabilities` en liste, affichage dans `EncounterTranscriptTab`.
9. En parallèle : M2, avec les écrans sur données réelles et la réorganisation de `src/Screen` (plan en 5 commits). Les items M0 restants : migrations versionnées, déverrouillage jamais muet, CI type-check, nettoyage du dépôt, `AGENTS.md`.
10. M6 : `HardwareGuard`. L'estimation de `AsrStep.ESTIMATED_RAM_BYTES` (1,6 Go) est trop basse, le pic mesuré est d'environ 2,5 Go. L'app doit dire « appareil insuffisant » au lieu d'attendre en silence.

**`TODO.md` à mettre à jour** au prochain passage :
- M3c, lot A : à marquer comme fait (`00319188`) ;
- lot B : le module s'appelle désormais `background-execution` (le texte dit encore `background-processing`) ;
- M0, « Course sur la connexion SQLite » : réglée par `4f9eea90`, à retirer.

---

## 11. Mes erreurs passées (pour ne pas les refaire)

| Erreur | Leçon |
|---|---|
| J'ai proposé un « temps 1 » de `secure-recorder` qui était déjà commité. | **`git log` avant toute proposition.** |
| J'ai exigé un `src/debug` alors que F. avait validé la gate `FLAG_DEBUGGABLE` dans le plan. | Lire les `docs/plan-*` avant de contester un choix. |
| J'ai écrit 2 068 736 au lieu de 2 069 760 (0x1F9500). | Calculer, pas estimer. |
| J'ai demandé que le réessai passe par la méthode d'annulation, ce qui aurait remis le backoff à zéro. | Relire le code concerné avant de prescrire. |
| J'ai placé l'UI de diarisation dans `TranscriptDetailScreen`. | C'est `EncounterTranscriptTab`. |
| J'ai laissé passer l'affirmation « le texte ne bouge pas, l'ASR est natif » (fausse : le décodage est en TS). | Contre-vérifier les affirmations de l'agent. |
| J'ai répondu à côté de la question sur `expo-background-task`. | Relire la question. |
| J'ai proposé « Android d'abord, iOS plus tard ». | F. veut l'isomorphisme, toujours. |
| J'ai annoncé un minimum Android 15, puis exagéré le coût du repli. | Partir des données de distribution, et regarder le coût réel. |
| Mon schéma Mermaid était illisible sur grand écran. | Pour un schéma macro, un SVG à la main. |
| Des sorties `device_bash` dépassaient les limites. | Commandes ciblées (`head`, `grep`). |

---

## 12. Repères

- **Dépôt :** `~/mnt/tiro-scribe` (depuis le lien ordinateur), branche `dev`.
- **Docs de référence :**
  - `docs/app_design_architecture.md` ;
  - `docs/inference-stack-executorch.md` ;
  - `docs/build-and-compilation-guide.md` ;
  - `docs/AUTH_GATED_BOOT.md` ;
  - `docs/plan-e2e-fake-mic.md` ;
  - `docs/plan-nommage-inference-pipeline.md` ;
  - `docs/plan-pipeline-boot.md` ;
  - `AGENTS.md` (doctrine pour l'agent) ;
  - `docs/archive/TODO-2026-11-11.md` (ancien journal détaillé).
- **Carte de l'architecture (périmée, au commit `8f9fd564`) :** https://claude.ai/artifact/MvnuohJbWeRNv8jqVJ2tFG
- **Sources Apple et Android utilisées pour le daemon :**
  - [BGContinuedProcessingTask](https://developer.apple.com/documentation/backgroundtasks/bgcontinuedprocessingtask) ;
  - [Forum Apple : identifiants avec joker](https://developer.apple.com/forums/thread/799126) ;
  - [Types de services au premier plan Android](https://developer.android.com/develop/background-work/services/fgs/service-types) ;
  - [Headless JS (React Native)](https://reactnative.dev/docs/headless-js-android).
- **Pièges d'environnement :** voir `TODO.md` §3. Les plus fréquents : APK périmé, Metro qui ne relit pas Babel, un seul agent et un seul Metro, `proof:bundle` jamais enveloppé dans `pnpm heavy`, émulateur à 6 Go, sessions agent-device orphelines.
