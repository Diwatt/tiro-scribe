# Plan — branchement du pipeline dans l'app (ex-T3)

État actuel : seul le `PipelineRunner` DevConsole fait tourner le pipeline. L'app réelle ne
transcrit rien — l'ancien chemin `StreamTranscriber` n'a aucun appelant hors DevConsole et n'est
JAMAIS déclenché à la fin d'un enregistrement (vérifié par grep, 20/11). Ce lot branche la
mécanique réelle (queue + invalidation + worker + budget). Périmètre exclu : lot (c) réveil à
froid base verrouillée — app ouverte et déverrouillée uniquement.

Arbitrages de F. (20/11) : classe `PipelineLifecycle` (pas `DeferredTranscription`, collision
avec la réponse `Deferred` du budget) ; diarization **gardée** (fonction métier en attente de
branchement — étapes diarize/speakers prévues au graphe, lot suivant) ; seule l'ancien chemin de
transcription est supprimé.

## 1. Où ça démarre (boot)

Le point unique post-déverrouillage est **`AppStartup.run()`, case
`TherapistAccessStatus.Active` → `StartupState.Ready`** : c'est là qu'aboutissent le déverrouillage
(`UnlockState.unlock()` : `Database.initialize` + survival probe + `appStartup.run()`) ET la
restauration (`RestoreState.openMainScreen()`). Précédent établi : `AppStartup` déclenche déjà le
download du modèle speaker en fond au boot. Un boot en `Onboarding` (première install, base neuve)
ne démarre pas le worker ; `Ready` seul démarre.

Nouvelle classe du domaine pipeline — **`PipelineLifecycle`** — seule responsable du vivage.
API : `start()`, `pauseForRecording()`, `processNewEncounter(encounterUuid)`, `stop()`. `start()` fait, dans
l'ordre :

1. `StepQueue.ensureQueueForEveryEncounter()` (backfill des séances déjà en base)
2. `StepInvalidator.invalidateOutdatedSteps()` (garde-fou MANAGED_VERSIONS_BY_STEP déjà en place :
   les stamps legacy ne sont jamais auto-invalidés)
3. la boucle du `PipelineWorker` (`processPending` en drain interruptible)

**Une seule boucle, jamais deux** : `start()` et `processNewEncounter()` ne relancent pas une boucle déjà
active — si elle tourne, ils signalent du travail nouveau et la boucle re-draine à sa sortie
 courante. Appel fire-and-forget depuis `AppStartup` : ne bloque pas le routage, erreur loggée,
jamais bloquante pour l'app. Le wiring est celui du `PipelineRunner` dev : `StepGraph` (vad,
windowing, asr), `StepQueue`, `StepInvalidator`, `ComputeBudget` (`SystemDeviceStateReader`,
`PaceRules`(`PaceSettings`), `SystemClock`, `UnitProvisioner`(`ModelCache`, probe accélérateur
`async () => false`)), `ProcessingProfile.default()`. Le worker gagne `resume()` (reset du drapeau
d'arrêt) : `requestStop()` seul ne permettrait jamais la reprise après un enregistrement.

⚠️ Le `RuntimeModelLoader` vit sous `src/DevConsole/Pipeline/` et le test d'architecture
`DevConsoleBoundary` interdit tout import de `src/DevConsole` hors sa route : il est déplacé (avec
sa factory de moteur Whisper) vers `src/Pipeline/ModelLoader/`, commentaire DEV WIRING conservé —
le catalogue de modèles (T2) le remplacera plus tard.

**Un modèle absent ne fait jamais échouer une tâche** (correctif bloquant de F.) : le chargeur
signale l'indisponibilité par une exception dédiée (`ModelUnavailableException`), le chemin de
réservation du budget la traduit en **`Deferred(ModelUnavailable)`** — la tâche reste `Pending`,
`nbRetries` intact ; au modèle présent suivant, le traitement repart normalement. Le même chemin
que `InsufficientMemoryException` → `Deferred(MemoryInsufficient)`.

## 2. Cycle de vie

- **Début d'enregistrement** : `EncounterRecorder.start()` →
  `recordingStatus.markRecordingStarted()` (avant l'ouverture physique : pendant que l'unité en
  cours finit, le budget refuse déjà `RecordingInProgress` ; un échec du start repose le drapeau)
  + `deferredTranscription.pauseForRecording()` (= `worker.requestStop()`).
  `RecordingStatus` n'a AUCUN appelant aujourd'hui — ce branchement l'active
  (`SystemDeviceStateReader` le lit déjà).
- **Fin d'enregistrement** : `EncounterRecorder.stop()` → `markRecordingStopped()` →
  `deferredTranscription.processNewEncounter(encounterUuid)` : `ensureQueueForEncounter` puis relance de la
  boucle (une seule règle de boucle, cf. § 1). Le statut `ToProcess` écrit au stop reste la
  source « à traiter ». Pause/resume : la séance n'est pas finie, le worker ne se réveille pas au
  resume.
- **Mise en arrière-plan** : aucun listener `AppState` n'existe dans l'app, et aucun n'est ajouté
  dans ce lot. **Le worker continue tant que l'OS laisse tourner le process.** Sur iOS, le JS est
  suspendu peu après la mise en arrière-plan hors enregistrement : l'exécution s'arrête là, et la
  reprise au retour au premier plan repose sur les curseurs checkpointés (replays idempotents) et
  les réservations orphelines reset au boot (`resetOrphanReservations`). Une app tuée par l'OS est déjà
  résiliente par les mêmes mécanismes.
- **Verrouillage du coffre** : il n'existe PAS de re-lock dans l'app aujourd'hui — le coffre se
  referme à la mort du process, le mot de passe est redemandé au boot suivant (AUTH_GATED_BOOT).
  L'arrêt propre correspondant est `DeferredTranscription.stop()` → renommé
  `PipelineLifecycle.stop()` : `requestStop` + attente de sortie de boucle +
  `releaseStepResources`. Prêt pour un futur re-lock ; rien d'autre à câbler aujourd'hui.

## 3. Ce que ça remplace (suppression, commit séparé)

L'ancien chemin n'a qu'un utilisateur : la DevConsole. **La diarization reste** (fonction métier
en attente de branchement, pas une couche de compatibilité) : `EncounterDiarizer*`,
`SpeakerTimeline`, `AttributedPhrase`, `AttributedTimedText`, `SpeakerOverlap`,
`AudioCutterPolicy.createForDiarization`, et `AsrInputSource` tant que la diarisation l'utilise
(consommateur restant : `EncounterDiarizerFactory`). Le lot suivant sera la diarization en étapes
du graphe.

- **Supprimé** : `src/Pipeline/Transcribe/StreamTranscriber.ts`,
  `StreamTranscriberFactory.ts`, `StreamTranscription.ts` ;
  `EncounterRepository.recordTranscription()` (le pipeline persiste par `replaceWindowTurns`) ;
  côté DevConsole : `EncounterTranscribe.ts`, `EncounterTranscribeSnapshot.ts`,
  `EncounterTranscribeCard.tsx` et les handlers `AudioScreen` associés.
- **Reste** : `ParakeetEngine` (bench DevConsole `ParakeetRunnerFactory`), `TimedText`
  (`SpeechSegment` en hérite). La DevConsole garde `PipelineRunner` (bench du pipeline différé).

## 4. UI minimale

- **« Transcrite » = file terminée, pas présence d'une ligne** : l'ASR écrit fenêtre par fenêtre,
  une `Transcription` existe dès la première fenêtre. `EncounterScreenState` (et `nbWaiting$`)
  dérivent l'état des **QueueItem** : toutes les étapes déclarées de la séance `Completed` =
  transcrite ; au moins une `Running` ou une séance partiellement traitée = en cours.
- **« Attente / en cours »** : les briques sont dessinées mais jamais alimentées —
  `EncountersHomeScreen` porte déjà `nbWaitingEncounters?` / `runningPercent?` (bloc « à
  transcrire » rendu, jamais branché). Branchement : `PipelineLifecycle` expose `nbWaiting$`
  (encounters dont la file n'est pas entièrement `Completed`) et `processing$` ; `HomeScreen` les
  passe à `EncountersHomeScreen`. `runningPercent` reste vide dans ce lot (aucune progression
  agrégée exposée par le worker).
- `EncounterSavedScreen` (séance enregistrée + rappel de charge) : inchangé. `QueueScreen` (non
  montée), `Status/*` (jamais utilisés), `GlobalActivityStatus` : pas touchés dans ce lot.

## 5. Tests (jest, ORM de test, harness existant)

1. **Boot avec 2 séances en attente** → `start()` : les deux transcrites, items `Completed`,
   boucle sortie en `Idle`.
2. **Une seule boucle** : `start()` + `processNewEncounter()` concurrents → un seul worker actif, toutes les
   séances traitées une fois.
3. **Modèle absent** → aucune tâche `Failed`, `nbRetries` inchangé (answer `Deferred(
   ModelUnavailable)`) ; modèle présent ensuite → traitement normal.
4. **Enregistrement pendant traitement** → drain en cours + `EncounterRecorder.start()` :
   statut marqué, worker arrêté sans corrompre l'item (re-`Pending`) ; à `stop()` → `wake` →
   reprise exactement au curseur checkpointé, aucune fenêtre rejouée deux fois.
5. **Arrêt propre (verrouillage)** → `PipelineLifecycle.stop()` pendant un drain : boucle
   sortie, lecteur ASR fermé (`releaseResources`), aucun item laissé `Running` après
   `resetOrphanReservations`.
6. **Séance à moitié traitée** → état « en cours », jamais « transcrite » (dérivation par la
   file, § 4).

## 6. Hors périmètre

Lot (c) réveil à froid base verrouillée ; catalogue T2 (moteur = wiring dev déplacé) ;
diarization comme étapes du graphe (lot suivant) ; `QueueScreen` ; re-lock du coffre ;
background tasks natifs.

## 7. Arbitrages tranchés par F. (20/11)

1. Nom : **`PipelineLifecycle`** — pilote tout le pipeline, pas seulement la transcription.
2. Diarization : **gardée**, suppression limitée à l'ancien chemin de transcription.
3. Chargeur : déplacement vers `src/Pipeline/ModelLoader/` **avec le correctif bloquant** :
   modèle absent → `Deferred(ModelUnavailable)` sans retry, jamais `Failed`.

Ordre des commits : plan corrigé → boot → enregistrement → modèle indisponible → état
« transcrite » par la file → suppression de l'ancien chemin → UI → tests d'intégration
complémentaires.
