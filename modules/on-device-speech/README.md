# on-device-speech

Expo module exposing the OS on-device speech-to-text engine for the offline STT
bench (see `docs/LIVE_PIPELINE.md` § 5). It transcribes a device audio file
through Android's on-device `SpeechRecognizer` or iOS 26 `SpeechAnalyzer`, and
emits statements with word timings and confidences. Strictly offline once the
language assets are installed.

## Architecture at a glance

Three layers, one bridge:

1. **TS facade** (`src/`) — the only surface the app imports. `Value/` holds the
   dataclasses and enums; the actor classes (`OnDeviceSpeech`,
   `NativeOnDeviceSpeech`) lazy-load the native module, validate every native
   payload through Zod schemas and build the domain objects.
2. **Native shared layer** — identical Kotlin and Swift classes (the same file
   names, the same behavior modulo syntax). `Value/` holds the dataclasses and
   enums; the root holds the actors and contracts. This is the isomorphic core.
3. **`Platform/` adapters** — the only place where the platform API differs.
   One adapter per platform, same class name and same public contract, hiding
   `SpeechRecognizer` vs `SpeechAnalyzer` and `RecognitionSupport` vs
   `AssetInventory`.

Every tree follows the same split: **root = behavior**, **`Value/` = data**,
**`Platform/` = native adaptation**.

```mermaid
flowchart TD
  subgraph consumer["TS consumer (app)"]
    card["OnDeviceSpeechBenchCard"]
    state["OnDeviceSpeechBenchState"]
  end

  subgraph facade["TS facade — modules/on-device-speech/src"]
    onDeviceSpeech["OnDeviceSpeech"]
    nativeLoader["NativeOnDeviceSpeech"]
    tsValues["Value/: SpeechWord / SpeechStatement / SpeechAvailability / SpeechFailure / SpeechHypothesis"]
  end

  subgraph bridge["Expo Modules bridge"]
    methods["AsyncFunctions: getAvailability / requestLanguageAssets / startTranscription / stop"]
    events["Events: onPartial / onStatement / onError / onEnd"]
  end

  subgraph shared["Native shared layer — identical Kotlin + Swift"]
    module["OnDeviceSpeechModule"]
    session["OnDeviceSpeechSession"]
    publisher["SpeechEventPublisher : SpeechEventReceiver"]
    normalizer["SpeechWordNormalizer"]
    emitter["SpeechResultEmitter"]
    nativeValues["Value/: SpeechWord / SpeechStatement / SpeechAvailability / SpeechEngine / TranscriptionOptions / SpeechErrorCode"]
    errors["SpeechException"]
  end

  subgraph adapters["Platform/ adapters — one per platform"]
    engine["SpeechTranscriptionEngine"]
    listener["SpeechRecognitionListener"]
    writer["SpeechPcmWriter"]
    inventory["SpeechAssetInventory"]
  end

  subgraph os["OS on-device engine"]
    android["Android: SpeechRecognizer + EXTRA_AUDIO_SOURCE"]
    ios["iOS 26: SpeechAnalyzer + SpeechTranscriber"]
  end

  card --> state
  state --> onDeviceSpeech
  onDeviceSpeech --> nativeLoader
  onDeviceSpeech --> tsValues
  nativeLoader --> methods
  methods --> module
  events --> onDeviceSpeech
  module --> events
  module --> publisher
  module --> session
  module --> inventory
  session --> engine
  engine --> listener
  engine --> writer
  engine --> emitter
  engine --> inventory
  listener --> emitter
  emitter --> publisher
  engine --> normalizer
  engine --> nativeValues
  engine --> errors
  inventory --> nativeValues
  inventory --> errors
  engine --> android
  engine --> ios
```

## The isomorphism rule

A class with the same name on both platforms **does the same thing** (same
fields, same flow, same method contract); only the syntax differs. When the
native API forces different work, that work lives in a `Platform/` adapter —
never in the shared layer.

| Responsibility | Shared (identical) | Adapter (`Platform/`) |
| --- | --- | --- |
| Expo glue | `OnDeviceSpeechModule` | — |
| Session lifecycle, single `onEnd` | `OnDeviceSpeechSession` | — |
| Events | `SpeechEventPublisher`, `SpeechEventReceiver` | — |
| Word normalization | `SpeechWordNormalizer` | — |
| Native result to domain events | `SpeechResultEmitter` | — |
| Failures | `SpeechException` | — |
| Data | `Value/`: `SpeechWord`, `SpeechStatement`, `SpeechAvailability`, `SpeechAssetStatus`, `SpeechEngine`, `TranscriptionOptions`, `SpeechErrorCode` | — |
| Native engine orchestration | — | `SpeechTranscriptionEngine` |
| Native request, results, audio feed | — | `SpeechRecognitionIntent`, `SpeechRecognitionListener`, `SpeechPcmWriter` |
| Language pack status and install | — | `SpeechAssetInventory` |

Platform-only internals live under `Platform/` too, because they only exist on
one side:

| Platform | Helper | Why it is platform-only |
| --- | --- | --- |
| Android | `SpeechAudioPipe` | the recognizer reads its PCM from a `ParcelFileDescriptor` pipe |
| Android | `WavPcmFormat` | `EXTRA_AUDIO_SOURCE` consumes raw PCM: the WAV header must be parsed by hand |
| Android | `RecognitionResultReader` | results arrive as a `Bundle` of `RecognitionPart` |
| Android | `SpeechMainThread` | `SpeechRecognizer` must be created and driven on the main thread |
| iOS | `SpeechAnalyzerInput` | the analyzer consumes an `AsyncStream` and dictates its own audio format |
| iOS | `SpeechLocaleReservation` | `AssetInventory` reserves the pack for the run |
| iOS | `SpeechTextResult` | `SpeechModuleResult` exposes range and finality, the text only exists on the concrete results |
| iOS | `RecognitionResultReader` | word timings live in `AttributedString` runs over `CMTimeRange` |

## Files

### TS facade — `src/`

| File | Role |
| --- | --- |
| `OnDeviceSpeech.ts` | Public facade: availability, assets, one awaited transcription run, statement/partial subscriptions |
| `NativeOnDeviceSpeech.ts` | Lazy native loader (`requireNativeModule`) + module contract type |
| `SpeechException.ts` | Facade failure carrying a `SpeechErrorCode` |
| `NativeModuleUnavailableException.ts` | Raised when the native module is not part of the build |
| `index.ts` | Barrel |

### TS data — `src/Value/`

| File | Role |
| --- | --- |
| `SpeechWord.ts` | Word dataclass + `SCHEMA` |
| `SpeechStatement.ts` | Statement dataclass + `SCHEMA` + `fromNative` |
| `SpeechAvailability.ts` | Availability dataclass + `SCHEMA` / `STATUS_SCHEMA` + `fromNative` |
| `SpeechFailure.ts` | Error payload dataclass + `SCHEMA` |
| `SpeechHypothesis.ts` | Partial hypothesis dataclass + `SCHEMA` |
| `TranscriptionOptions.ts` | Outbound options + `SCHEMA` / `TranscriptionOptionsPayload` |
| `SpeechAssetStatus.ts` / `SpeechEngine.ts` / `SpeechErrorCode.ts` | Enums matching the native values |

### Native shared layer (same names on both platforms)

Root (behavior and contracts): `OnDeviceSpeechModule`,
`OnDeviceSpeechSession`, `SpeechEventPublisher`, `SpeechEventReceiver`,
`SpeechWordNormalizer`, `SpeechResultEmitter`, `SpeechException`.

`Value/` (data): `SpeechWord`, `SpeechStatement`, `SpeechAvailability`,
`SpeechAssetStatus`, `SpeechEngine`, `TranscriptionOptions`, `SpeechErrorCode`.

### `Platform/` adapters (same names on both platforms)

`SpeechTranscriptionEngine`, `SpeechAssetInventory`, `SpeechPcmWriter`,
`SpeechRecognitionListener` — plus the platform-only helpers listed above.

```text
android/src/main/java/expo/modules/ondevicespeech/
  OnDeviceSpeechModule.kt
  OnDeviceSpeechSession.kt
  SpeechEventPublisher.kt
  SpeechEventReceiver.kt
  SpeechWordNormalizer.kt
  SpeechResultEmitter.kt
  SpeechException.kt
  Value/
    SpeechWord.kt
    SpeechStatement.kt
    SpeechAvailability.kt
    SpeechAssetStatus.kt
    SpeechEngine.kt
    TranscriptionOptions.kt
    SpeechErrorCode.kt
  Platform/
    SpeechTranscriptionEngine.kt
    SpeechAssetInventory.kt
    SpeechPcmWriter.kt
    SpeechRecognitionListener.kt
    SpeechRecognitionIntent.kt
    SpeechAudioPipe.kt
    SpeechMainThread.kt
    RecognitionResultReader.kt
    WavPcmFormat.kt

ios/
  OnDeviceSpeechModule.swift
  OnDeviceSpeechSession.swift
  SpeechEventPublisher.swift
  SpeechEventReceiver.swift
  SpeechWordNormalizer.swift
  SpeechResultEmitter.swift
  SpeechException.swift
  Value/
    SpeechWord.swift
    SpeechStatement.swift
    SpeechAvailability.swift
    SpeechAssetStatus.swift
    SpeechEngine.swift
    TranscriptionOptions.swift
    SpeechErrorCode.swift
  Platform/
    SpeechTranscriptionEngine.swift
    SpeechAssetInventory.swift
    SpeechPcmWriter.swift
    SpeechRecognitionListener.swift
    SpeechAnalyzerInput.swift
    SpeechLocaleReservation.swift
    SpeechTextResult.swift
    RecognitionResultReader.swift
```

## Native contract

Module name: `OnDeviceSpeech`.

### Methods (`AsyncFunction`)

| Method | Arguments | Result |
| --- | --- | --- |
| `getAvailability` | `locale: string, engine: SpeechEngine` | `{ isOnDeviceAvailable, status, installedLanguages, pendingLanguages, supportedLanguages }` |
| `requestLanguageAssets` | `locale: string, engine: SpeechEngine` | asset status string |
| `startTranscription` | `filePath: string, locale: string, options: TranscriptionOptions` | resolves when the session started |
| `stop` | — | stops the session |

`TranscriptionOptions` = `{ engine, pacedRealTime, segmentedSession }`.
`pacedRealTime` and `segmentedSession` only affect the Android feed; iOS always
streams through the analyzer. The `engine` of the availability and asset calls
selects the iOS module and preset (`timeIndexedTranscriptionWithAlternatives` for
`SpeechTranscriber`, `timeIndexedLongDictation` for `DictationTranscriber`);
Android ignores it and always probes its on-device recognizer.

### Events

| Event | Payload |
| --- | --- |
| `onPartial` | `{ text }` |
| `onStatement` | `{ text, startMs, endMs, words: [{ text, startMs, endMs, confidence }] }` |
| `onError` | `{ code, message }` — `code` is a `SpeechErrorCode` |
| `onEnd` | none — emitted exactly once per session |

### Error codes

`ASSET_NOT_INSTALLED`, `ENGINE_FAILED`, `FEED_FAILED`, `RESULTS_FAILED`,
`SESSION_BUSY`, `UNSUPPORTED_DEVICE`, `UNSUPPORTED_FILE`.

Both platforms emit the same set, so the JS side never branches on the OS. The
TS enum mirrors them (`SpeechErrorCode`).

## TS facade (`OnDeviceSpeech`)

The public surface is smaller than the native contract, and shaped so that `await`
always means what it says:

```ts
const speech = new OnDeviceSpeech();
const statements = await speech.onStatement((statement) => statements.push(statement));
const partials = await speech.onPartial((text) => show(text));

await speech.transcribe(filePath, 'fr-FR', options); // resolves when the run is over
statements.remove();
partials.remove();
```

- `transcribe(filePath, locale, options?)` starts the run **and resolves on the
  native end**, so completing a run never depends on catching an event in time.
  A native failure rejects with `SpeechException` (`code` = a `SpeechErrorCode`).
- A second `transcribe` while one runs rejects with `SESSION_BUSY` without
  touching the native module; the session is never replaced mid-run.
- `stop()` ends the current run: the pending `transcribe` resolves. No-op when
  nothing runs, and the native module stops any session on app teardown.
- `onPartial` and `onStatement` stay event-based: subscribe before calling
  `transcribe` to catch the whole run.
- `requestLanguageAssets(locale)` resolves to a typed `SpeechAssetStatus`.
- The native `onEnd` / `onError` events are consumed by `transcribe` and are not
  re-exposed, so there is one way to observe the end of a run.

`NativeModuleUnavailableException` is raised when the native module is not part
of the build (Expo Go, development client without the module).

## One run, end to end

```mermaid
sequenceDiagram
  participant JS as OnDeviceSpeech (TS)
  participant Mod as OnDeviceSpeechModule
  participant Ses as OnDeviceSpeechSession
  participant Eng as SpeechTranscriptionEngine
  participant OS as OS engine
  JS->>Mod: subscribe(onPartial, onStatement)
  JS->>Mod: subscribe(onEnd, onError) — internal to transcribe
  JS->>Mod: startTranscription(filePath, locale, options)
  Mod->>Ses: start(filePath, locale, options)
  Ses->>Eng: start(..., eventHandler, onFinished)
  Eng->>OS: prepare engine + feed PCM
  loop results stream
    OS-->>Eng: volatile result
    Eng-->>JS: onPartial (listener, then emitter, then publisher)
    OS-->>Eng: final result
    Eng-->>JS: onStatement (listener, then emitter, then publisher)
  end
  OS-->>Eng: end of audio
  Eng->>Ses: onFinished
  Ses-->>JS: onEnd (once)
  JS->>JS: transcribe resolves, run subscriptions removed
```

`stop()` and any runtime failure converge to the same single `onEnd`; the
session owns that guarantee, the engine only reports `onFinished`.

## Native ownership / dependencies

- `OnDeviceSpeechModule` creates the `SpeechEventPublisher`, one
  `OnDeviceSpeechSession` and one `SpeechAssetInventory` per availability call.
- `OnDeviceSpeechSession` owns a `SpeechTranscriptionEngine` and a
  `SpeechEventReceiver`, and guarantees one `onEnd`.
- `SpeechTranscriptionEngine` owns the native engine and orchestrates the
  adapters; it calls `onFinished` once.
- `SpeechRecognitionListener` receives the native results, extracts the text
  and the words, and forwards them to the emitter; it asks the engine to finish
  when the stream ends or fails.
- `SpeechPcmWriter` writes the WAV PCM into the native engine input (pipe or
  analyzer stream) at the requested pace.
- `SpeechResultEmitter` shapes one extracted result into a hypothesis or a
  statement through the handler (shared normalization and bounds).
- `SpeechAssetInventory` returns `SpeechAvailability` / `SpeechAssetStatus` and
  throws `SpeechException`.

## Tests

- Kotlin: `./gradlew :on-device-speech:testDebugUnitTest` (`SpeechEngineTest`,
  `SpeechEventPublisherTest`, `SpeechResultEmitterTest`, `SpeechWordNormalizerTest`,
  `WavPcmFormatTest`).
- Swift: `xcodebuild test -scheme OnDeviceSpeech-Package -destination 'platform=iOS Simulator,name=iPhone 17'`
  (`SpeechEngineTests`, `SpeechEventPublisherTests`, `SpeechResultEmitterTests`,
  `SpeechWordNormalizerTests`, `RecognitionResultReaderTests`).
- TS: `pnpm --filter on-device-speech test:ts`.
- Repo gates: `tsc --noEmit`, `jest`, `naming:check`, `proof:bundle`.

Every Swift test case has its Kotlin equivalent, except `RecognitionResultReaderTests`: its
Android counterpart is `RecognitionResultReader`, which needs a `Bundle` and a
`RecognitionPart` and so would require Robolectric.

The Swift package target excludes `OnDeviceSpeechModule.swift` (it depends on
`ExpoModulesCore`), so the Expo glue is only compiled in a full native build.
