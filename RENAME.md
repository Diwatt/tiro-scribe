# Nettoyage du nommage — acteurs et valeurs

Plan de migration du dépôt vers la règle formalisée dans `AGENTS.md` (§ Standards →
« Acteurs et valeurs (toute arborescence de domaine) »). Document de pilotage : un lot à la
fois, chaque lot validé avant le suivant, aucun commit sans go explicite.

## Règle appliquée

Règle à jour : `AGENTS.md` § « Rôles et noms ». Depuis le 08/12/2026 elle remplace le « nom
d'agent » obligatoire et la paire acteur / valeur par trois catégories (acteur, objet de travail,
valeur immuable). `Resolver` redevient légitime quand c'est l'action réelle ; `Gate` reste banni.

### Critère de tri (tranché)

Un appelant **délègue un travail** à un acteur : il consomme une entrée, produit la sortie du
domaine, peut tenir un état de travail et en général en orchestre d'autres. Une valeur est la
**donnée échangée** plus ses petites règles locales : aucun effet externe, aucun abonnement,
aucune orchestration. Un tampon mutable manipulé par un acteur est un **objet de travail** (racine, hors Container) ; une classe qui
publie, s'abonne ou persiste est un acteur. Les interfaces de contrat restent à la racine, à côté
de leur acteur.

## Procédure d'un lot

1. `mv` (jamais `git mv`) — la revue se fait dans la working tree, pas dans l'index.
2. Imports internes au dossier : `'./X'` → `'./Value/X'`.
3. Consommateurs croisés : ceux qui passent par un barrel (`@/Pipeline`, `@/InferenceModel`,
   `@/DevConsole`) ne bougent pas ; les imports directs (autres dossiers de `src/`, `tests/`)
   sont mis à jour. Le barrel créerait un cycle, d'où le recours fréquent au chemin profond.
4. Barrel : `'./<Dossier>/X'` → `'./<Dossier>/Value/X'`.
5. Tests : ils restent **plats** (`tests/Pipeline/Cut/X.test.ts`, pas de `tests/**/Value/`) —
   précédent du lot 1, seuls les spécificateurs d'import changent.
6. `README.md` du dossier quand le lot dépasse la poignée de classes (carte des rôles, même
   modèle que `src/Pipeline/Fusion/README.md`).
7. Docs : réaligner la section du dossier dans `docs/plan-nommage-inference-pipeline.md`
   (encore partiellement périmée : `AsrRunInput`, `VadWindowFramer`, `ComputeBudget`) et les
   chemins cités dans `docs/glossaire-asr.md`.
8. Tests d'architecture : `tests/Architecture/{ThrottleFrontier,DevConsoleBoundary,`
   `StepGraphNeutrality}.test.ts` contiennent des chemins **en dur** dans leurs assertions — à
   relire, pas seulement à réécrire.
9. Gates obligatoires : `pnpm exec tsc --noEmit`, `pnpm jest`, `pnpm run naming:check`
   (`naming:test` seulement si `rules/` a changé).
10. Rapport court : fichiers déplacés, imports touchés, gates. Puis validation avant le lot
    suivant.

## Déjà fait

- [x] **Lot 0 — `Pipeline/Fusion`** : 6 acteurs à la racine, 13 valeurs dans `Value/`,
  `README.md` de rôles. Renommages acteurs : `TrackWordStream` → `TrackWordReader`,
  `TurnFolding` → `TurnAssembler`, `FusionDeltaText` → `FusionDeltaFormatter` ;
  valeurs : `TrackInsertion` → `TrackWordInsertion`. Méthodes : `fuseOf` → `fuse`,
  `alignOf` → `align`, `takeOf` → `read`, `consumeOf` → `consume`, `addOf` → `addAlignmentOf`,
  `TrackSignal.of` → `measure`, `TurnAssembler.of` → `forWords`,
  `TrackWordReader.of` → `forTrack`.
- [x] **Lot 1 — `Data/` → `Value/`** : `Pipeline/Throttle/Data` (10 fichiers) et
  `DevConsole/Data` (29 fichiers) renommés `Value/`, 65+ sites d'import réécrits (`.ts` et
  `.tsx`), référence de plan mise à jour dans `docs/plan-nommage-inference-pipeline.md`.
- [x] **Lot 2 — `Pipeline/Cut`** : 6 valeurs déplacées dans `Value/` (`AudioCutterPolicy`,
  `AudioPhraseFrame`, `AudioPhraseVoicing`, `AudioSegment`, `CutPhrase`, `PreRoll`), 8 acteurs
  à la racine, `README.md` de rôles. 30 imports internes et 13 lignes de barrel réécrits,
  consommateurs croisés mis à jour (`Live/LiveVadPass`, `Step/VadStep`,
  `Diarize/EncounterDiarizerFactory`) et 12 tests. `AudioPhraseVoicing` tranché en valeur.
- [x] **Lot 3 — `Pipeline/Orchestration`** : 8 valeurs dans `Value/` (`ActivityJob`,
  `ActivityWait`, `EncounterProcessingStatus`, `EncounterProgress`, `FinishedJob`,
  `PipelineActivitySnapshot`, `ProcessingProfile`, `ReservedJob`), 10 acteurs à la racine,
  `README.md` de rôles. 25 imports internes, 14 lignes de barrel, consommateurs croisés
  (`Throttle/Throttle`, `Background/BackgroundLeaseCoordinator`, `Recording/AudioDestroyer`)
  et 4 tests. Résidu du lot 1 corrigé au passage :
  `tests/Pipeline/Throttle/Data/PaceDecision.test.ts` remonté à plat.
- [x] **Lot 4 — `Pipeline/Diarize`** : 12 valeurs dans `Value/` (`DiarizationPolicy`,
  `DiarizationResult`, `PhraseVoiceprint`, `SpeakerLabeledPhrase`, `SpeakerLabeledText`,
  `SpeakerOverlap`, `SpeakerTimeline`, `TherapistNamingDecision`, `VoiceAssignment`,
  `VoiceLabel`, `SpeakerReplay`, `VoiceSplit`), 5 acteurs à la racine, `README.md` de rôles.
  32 imports internes, 6 lignes de barrel, consommateurs croisés (`Step/SpeakerAttributionStep`,
  `DevConsole/State/SpeakerCalibrationState`, `DevConsole/State/TwoVoiceDiarizationState`)
  et 5 tests. Corrigé après coup : `VoiceSplit` n'était pas une valeur mais un acteur qui
  s'ignorait — son calcul est sorti dans `VoiceSplitter` (acteur, `determine` → `split`), et
  `VoiceSplit` ne garde que les centroïdes, les affectations et la politique.
- [x] **Lot 5 — `InferenceModel/Installation`** : 3 valeurs dans `Value/` (`DownloadState`,
  `ModelArtifact`, `ModelDownloadFailureMessage`), 13 acteurs à la racine, `README.md` de
  rôles. Renommages : `ModelInstallationFeed` → `ModelInstallationAnnouncer`,
  `ActiveModelDownloads` → `ModelDownloadProgress` (nom au pluriel qui cachait le rôle),
  `Installer.getActiveDownloads()` → `getDownloadProgress()`,
  `HomeState.activeDownloads` → `downloadProgress`. Suppressions : `DownloadTask`
  (`interface` sans appelant hors `DownloadQueue.fromTask()`, elle-même sans appelant) et
  `ModelDownloadQueueStats` + `DownloadQueueRepository.getStats()`, dont le seul appelant
  était son propre test — la valeur et sa factory statique ne servaient aucun consommateur.
  Reclassé en acteur : `ModelDownload` exécute le transfert, la vérification, la promotion et
  l'annonce.
- [x] **Lot 6 — les trois petits** : `DeviceState` (3 valeurs : `DeviceState`, `DeviceMemory`,
  `ThermalStatus`), `Recording` (1 : `RecordedAudioInspection`), `ModelLoading` (1 :
  `ReservedModels`) déplacées dans leur `Value/`. 24 imports internes, 5 lignes de barrel,
  consommateurs croisés (`Throttle/*`, `Step/*`, `Live`, `DevConsole/Overlay`, `ModelCache`…) et
  8 tests, dont les chemins en dur de `tests/Architecture/ThrottleFrontier.test.ts`.
- [x] **Lot 7 — `Pipeline/Background`** : `BackgroundLeaseReport` déplacé dans `Value/`, les 4
  autres (dont l'interface `BackgroundLeaseObserver`) restent acteurs.
- [x] **Lot 8 — racine `Pipeline/`** : `Pipeline/Value/` créé, `AsrSegmentDecodeReport` et
  `PipelineTimings` (+ `PipelinePhase`) déplacés — les deux sont des valeurs (un rapport et un
  accumulateur de durées). `AsrDecodeJournal` reste acteur, `Clock` et `SystemClock` aussi.

- [x] **Lot 9 — revue critique du nommage (08/12)** : `Fusion/` → `Collation/`
  (`TranscriptFusion` → `TranscriptCollator.collate()`, `Fusion*` → `Collated*`/`CollationRequest`,
  `FusionDeltaFormatter` → `CollationDeltaFormatter`, `DivergentWord` → `VariantReading` avec
  `referenceText`, `TrackWord` → `WordVariant`, `TrackWordReader` → `UnclaimedTrackWords` avec
  `findNear`/`claim`, `TurnAssembler.forWords` → constructeur public). Throttle : unions
  discriminées (`GrantedPace | WaitingPace | RefusedPace`, `GrantedAdmission | WaitingAdmission |
  RefusedAdmission`, enum `Verdict`), drapeaux « lu une fois » supprimés, `slowedDown` →
  `DeviceStrainMonitor.slowDown`, `ThrottleState` → `Value/`. `TherapistVoiceResolver` →
  `TherapistVoiceReferenceLoader.load()`. `PreRoll`, `AudioPhraseVoicing` → racine de `Cut/`
  (objets de travail). 55 méthodes `…Of` renommées (`getXOf` ou verbe sans `Of`).
  `ErrorMessage.describe` remplace 4 copies de `getMessageOf`. Règles ast-grep :
  `no-identity-static-factory`, `no-of-without-get`, `value-is-immutable`, `jsdoc-max-lines`,
  `no-french-comment`, `Gate` dans `no-noise-naming`.

## Reste à faire

- `PipelineActivitySnapshot` (`Orchestration/Value/`) : 7 champs publics mutables, signalés par
  `value-is-immutable` → le rendre immuable (transitions `with*`) ou le sortir en objet de travail.
- `jsdoc-max-lines` : ~300 avertissements à résorber par dossier, puis passer la règle en *error*.
- `no-french-comment` : plus aucun avertissement → à passer en *error* après ta relecture.

## Hors périmètre

- `src/Pipeline/Step` : uniquement des acteurs (les quatre steps + l'interface), rien à sortir.
- `src/Entity` : c'est déjà le dossier de valeurs du domaine persistant, pas un dossier mixte.
- `src/Util` : interdit par la règle « NO top-level utils », suivi dans `TODO.md` § Hygiène,
  pas ici.
- Les renommages de classes prévus par `docs/plan-nommage-inference-pipeline.md` mais non
  appliqués (`SpeakerLabeledPhrase` → `PhraseSpeaker`, etc.) : ce plan ne s'en occupe pas ; ils
  seront rayés ou repris séparément.
