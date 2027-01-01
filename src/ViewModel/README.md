# ViewModel

Everything a screen renders, prepared before React: the observable state that drives the screen, the
reads that fill it, and the wording that turns values into a view. Screens stay dumb and bind actions;
this folder owns the chain `Route → State → Loader → Loaded*` and `State → Presenter → *View`.

There is no barrel: import the sub-path (`@/ViewModel/Encounter/Sheet/EncounterSheetState`).

## Roles

| Role | Holds | Never does |
|---|---|---|
| `XState` | public observables, `view$`, actions, navigation | read a repository for display, compose wording directly |
| `XLoader` | repository and service reads, returns a `LoadedX` | import `Localization` or a formatter |
| `LoadedX` | the read facts | carry labels |
| `XPresenter` | pure mapping `LoadedX` + live state → `*View` | I/O |
| `XFormatter` | one value → one text fragment | build a whole screen view |
| `*View` | everything the screen displays (`Value/`) | expose an entity |
| `Value/` | immutable classes, `readonly` fields only | store mutable state |

Rules that follow:

- Only the `State` calls the `Presenter`; a route reads `state.view$` and binds the actions.
- A small screen does not need every role: a `Loader` or a `Presenter` exists only when it has work.
- Exception — a small screen or step calls one Formatter directly from its State, with no Presenter of
  its own: `PatientListState` (`PatientFormatter`), `EncounterListState` (`EncounterPreviewFormatter`),
  `RecordingScreenState` (`VoiceLevelFormatter`), `AccountState` (`PasswordStrengthFormatter`) and the
  shared `ModelInstallState` (`ModelsFormatter`, for the non-worded `ModelInstallSummary`). A Presenter
  appears here only once the wording outgrows one call.
- A Formatter that renders one small view (a card, a panel, a row) stays a Formatter: `NoticeFormatter`,
  `AskFormatter`, `HomeFormatter.getDownloadPanel` and `getRecordHero`, `SummaryFormatter`. A
  Presenter is the role that assembles the whole screen view.
- Public observables carry the `$` suffix (`view$`, `selectedTab$`, `queue$`).
- A screen loading its data uses `ScreenLoadState` + `ScreenLoadFrame` (`ScreenLoad/`); Legend-State
  distributes `Observable<Union>` across union members, so the one cast lives in `ScreenLoadState`.
- A screen with a live reading (home, queue, models, settings, unlock) computes its view with
  `computed(...)` instead of a loading union.

## Folders

One folder per screen. A domain with several screens groups them under its name, with the screen
folder as the next level. The folder name follows the screen role rather than the `src/Screen/` path:
the encounter screen under `Screen/Encounter/Sheet/` lives in `Encounter/Sheet/`.

| Domain | Screens and actors |
|---|---|
| `Encounter/Sheet/` | encounter sheet: `EncounterSheetState`, loader, presenter, formatters, `Value/`, voice tab in `Voice/` (`AspectCatalog`, `ChangeRanker`, `MeasureValueFormatter`, `MomentTimelineFormatter`) |
| `Encounter/Analysis/` | analysis follow-up: state, loader, presenter, `Value/` |
| `Encounter/Recording/` | pre-encounter and capture: `PreEncounterState`, `RecordingScreenState`, `AudioRecordingState`, `VoiceLevelTracker`, voice level values |
| `Encounter/List/` | encounters list and previews: `EncounterListState`, `EncounterPreviewLoader`, `EncounterPreviewFormatter` |
| `Encounter/Export/` | `ExportState` |
| `Voice/History/` | voice history |
| `PatientIdentification/` | attaching an encounter to a patient, or naming a new one |
| `Patient/Sheet/`, `Patient/List/`, `PatientIdentity/` | patient sheet, list and identity block (`PatientPreviewView`, `PatientStatus` in `Patient/Value/`) |
| `Queue/` | background queue: `QueueState`, `QueueScreenState`, `QueueScreenPresenter`, `QueueFormatter`, analysis stages |
| `Home/`, `Models/`, `Settings/` | home feed, models page, settings pages |
| `Onboarding/`, `Start/`, `PatientSearch/`, `Scenario/` | onboarding wizard, unlock and recovery, patient search, scenario loader |
| `Wording/` | shared formatters used by two screens or more: `PatientFormatter`, `EncounterHeadingFormatter` |
| `Device/` | `DeviceMonitor`, `DiskSpaceAvailability` |
| `Activity/` | `ActivityBarState` |
| `ScreenLoad/` | `ScreenLoadState`, `ScreenLoad`, `ReadyScreen`, `LoadingScreen`, `FailedScreen`; the `ScreenLoadFrame` component lives in `src/Screen/` |

## Not here

Domain entities and persistence stay in `src/Entity/` and `src/Repository/`. Screen components live in
`src/Screen/` and never compute wording or read repositories.
