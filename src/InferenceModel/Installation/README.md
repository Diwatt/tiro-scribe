# Installation

Downloads, verifies and installs the inference model bundles, and announces a finished install so
the pipeline can pick the fresh model up.

## Actors

In call order.

| File | Role |
|---|---|
| `Installer` | The orchestration entry point: resolves the language, asks `ModelConfigResolver` whether every capability is installed, downloads the missing ones through the `Downloader` and hands the caller the live progress. |
| `Downloader` | The bundle lifecycle: hands an installed model back at once, queues one download per artifact, follows it to completion and keeps the local catalogue in step. It also repairs a corrupted bundle (erase then re-download). |
| `ModelConfigResolver` | The one place a capability turns into its config: local catalogue first, network only when the entry misses. Every cache entry is checked against `ModelVariantContract`: an entry outside the contract is invalidated and refreshed, never served. `markAsInstalled` is the only write path and skips an incomplete or contract-incompatible bundle, so a newer remote version whose files are not downloaded yet never evicts the working offline entry. |
| `ModelVariantContract` | The catalogue variants this build of the app can run, one expected variant per capability plus the supported ASR profiles. An entry outside the contract describes artifacts whose tensor shapes moved on, so the resolver rejects it and a fresh fetch outside the contract raises `ModelUnavailableException`. |
| `IntegrityChecker` | Answers whether an installed bundle still matches its install hashes, once, after a failed load. Files absent from disk are the download path's business, not corruption. |
| `DownloadNetworkAuthorizer` | The one decision every download passes: unmetered downloads at once, cellular waits for the explicit in-session consent, offline never downloads. It refuses before the queue is touched, so a refused download leaves no pending entry behind. `assertOnline` covers the catalogue fetch, which only needs a link. |
| `ExpoNetworkStateReader` | Reads the connection from expo-network and signals its changes. Unknown or unreadable reads as cellular, so the download asks for the consent instead of bypassing the policy. |
| `ConfigProvider` | Fetches the remote catalogue: one config by capability, all of them, or their total size. No disk access. |
| `CatalogueCache` | The local copy of the last working catalogue entry: one versioned JSON per capability and language under `Documents/models/catalogue/`. Format and file I/O live here, like the keyfile store. An absent, corrupt or unknown-version file reads as a miss, a failed write never interrupts the download, and `invalidate` drops an entry the contract rejected. |
| `ModelDownloadQueue` | Tracks active download sessions: persists queue entries through `ModelDownloadTaskRepository` and caches one download per capability while it runs. It also builds the already-completed download an installed bundle answers with, so every download is built from the same collaborators. |
| `ModelDownload` | Executes one queued download: state and progress tracking, one file at a time through the transfer, verification and promotion, then the install announcement. |
| `HttpFileTransfer` | Downloads a file into a `.part`, resuming from the bytes already on disk; the caller verifies the part and promotes it, so a corrupted part never becomes the artifact. Streams in bounded chunks. |
| `ChecksumVerifier` | Verifies the SHA-256 checksum of a downloaded file. |
| `ModelArtifactStorage` | Resolves where an artifact lives on disk and promotes, erases or inspects it. |
| `ModelInstallationAnnouncer` | The one place a finished install announces itself: a download publishes on completion, and whoever waits on a fresh model subscribes. The installation layer never imports the pipeline. |
| `ModelDownloadTracker` | The live download progress the Home screen displays: subscribes to the active downloads and derives one observable per field. |

## Values (`Value/`)

Data with their own small rules, no I/O, no orchestration.

| Stage | Classes |
|---|---|
| Status | `DownloadState` (pending, downloading, paused, completed, failed) |
| Artifact | `ModelArtifact` (a bundle file resolved by role: stable URI, lazy text read) |
| Failure | `ModelDownloadFailureMessage` (the localized status line of a failed download) |

## Not here

`ModelDownloadTask` and `ModelDownloadTaskStatus` (`src/Entity`) are the persisted records;
`ModelDownloadTaskRepository` (`src/Repository`) owns their queries. The model loaders that consume an
installed `ModelArtifact` live in `src/InferenceModel/{Asr,Vad,Pitch,SpeakerRecognition}`.
