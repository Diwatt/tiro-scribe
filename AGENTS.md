# Tiro Scribe

---

## AI Assistant Workflow

### Project Context & Memory

At the start of any task, read in this order:
1. `docs/CONTEXT.md` (goal, architecture, conventions)
2. `docs/PROGRESS.md` (milestones, recent decisions)
3. agentmemory: `memory_recall` with a query starting with `tiro-scribe` plus the task

Where things go:
- `docs/CONTEXT.md`: only when the architecture or a convention changed.
- `docs/PROGRESS.md`: milestones only (dated entry: what, why, what remains). Not a work log.
- agentmemory: working memory shared across threads. At the end of every thread or significant task,
  save a `[tiro-scribe][handoff]` entry (done, remaining, files touched, open questions).
  Save `[tiro-scribe][decision]` and `[tiro-scribe][gotcha]` entries when they arise.
- Parallel threads: before touching files mentioned in a recent handoff, re-run `memory_smart_search`.

agentmemory writes are local and are not covered by the per-action "go" of the Delivery boundary section.
Never save patient or session data (names, transcripts, audio content, fixtures), secrets, or cryptographic
material: consolidation is processed by an external LLM provider.

Stay concise: no code duplication, only the decisions and their rationale.

### Language

Chat output addressed to the user is **French** — chat, explanations, questions, plans, summaries. Never produce English prose in the chat. Commit messages and branch names are **English**.

**No French in the code, ever.** Everything that lives inside the codebase is **English only**: identifiers, comments, JSDoc, exception messages, log strings, user-facing literals (these also go through `Localization/`), and any README or doc file placed inside code folders (`src/**`, `tests/**`, `modules/**`, `ios/**`, `android/**`, `plugins/**`). Exception: a doc the user explicitly asks for in French — it then lives in `docs/`, never inside code folders.

Project-level steering documents (`TODO.md`, `docs/`) keep the existing French convention.

### Delivery boundary — human in the loop (critical)

The agent **never sends code and never deploys by itself**, and this generalizes to **every outbound action**: anything that leaves the local workspace or mutates an external system — `git commit` / `push` / `merge`, posting comments or approvals, publishing artifacts — requires an explicit, per-action "go" from the user in the current conversation. The agent prepares, explains, and proposes; **the user executes the decision**. A past authorization never carries over. Purely read-only inspection (`git status`, `git log`, `git diff`, `git show`, `git blame`) never requires approval.

**Review before staging:** the user reviews changes in Zed's Edits panel, which tracks the working tree — a `git add` moves files into the index and empties that view. Never stage before the user's explicit post-review go, even when the commit itself was already approved: leave the changes unstaged until the review is done, then run the targeted add and the commit at once.

### Git

Never run mutating git commands (`commit`, `push`, `pull`, `branch`, `stash`, `merge`, `rebase`, `tag`) unless the user explicitly asks for that exact operation in the current conversation. Read-only inspection is allowed and must use `--no-pager`.

### Terminal

Never append `| tail`, `| head`, or other output-truncation modifiers to terminal commands — execute them raw so output streams to the UI.

### MCP Tools (Zero-Hallucination Policy)

You have access to MCP servers. Use them proactively:

- **Context7:** ALWAYS use this tool to read the latest official documentation for `expo`, `expo-router`, `react-native`, `react-native-paper`, `@mikro-orm/core`, `@legendapp/state`, and `zod` before using their APIs to prevent hallucinations
- **Sequential Thinking:** Use this tool to break down complex architectural changes or MVVM refactoring before writing the code

### Device & UI Debugging (agent-device)

`agent-device` (global npm CLI) is the device-pilot tool: session-based automation with `@refs`, selectors (id/role/text/label), and `--settle` waits. Full guides live in the CLI itself: `agent-device help workflow` (refs, selectors, waits, recovery), plus `help react-native`, `help debugging`, `help gestures` — read the matching guide before a new kind of interaction

- **Start with open:** `agent-device open com.tiroscribe.app --foreground` starts the session and returns the initial interactive snapshot with refs. Do not probe first with `devices`/`apps`/`snapshot` — list them only for an unknown app id, never invent one. End every session with `agent-device close`
- **Act then read the diff:** `press|click|fill|scroll|back <target> --settle` acts, waits for quiet, and prints the UI diff — continue from that diff. Run `snapshot -i` only when the diff lacks the next target. Verify expectations with the diff, `wait text "..."`, `wait <selector>`, or `wait absent <selector>` — a bare screenshot is not verification
- **Boot through agent-device:** `agent-device boot` (AVD: `Pixel_8` — profile `pixel_8` factory settings plus `hw.ramSize=4096` (MB, no suffix — a `4G` value is silently ignored), `disk.dataPartition.size=12G`, `hw.gpu.enabled=yes`), never manually. Android package: `com.tiroscribe.app`. A 2 GB AVD gets the ASR bundle killed by lmkd right after model load — keep 4 GB
- **UX/UI debugging loop:** the user names a screen → agent navigates itself (`open`, `click`), captures evidence (`snapshot`, `screenshot`), and audits against Material Design 3, touch targets (48dp), and contrast — cross-referencing `Screen/`, `State/` and `theme/` source code
- The Android 16 KB compatibility dialog at launch is dev-only; dismiss it ("Don't Show Again")
- **Device doctor (`pnpm dev <sub>`)**: bench plumbing outside agent-device's scope — `report` (bench readiness: Mac RAM, Metro, adb reverse, keyfile, models/fixtures, VmHWM, battery/thermal), `mem`, `thermal`, `pool`, `card`/`pull` for bench results. Device interaction (taps, typing, screenshots, app restart) stays with agent-device — never duplicated in the doctor
- **E2E (`e2e/flows/*.ad`):** one versioned `.ad` per scenario — suite `pnpm e2e`, single flow `pnpm e2e:one e2e/flows/<name>.ad`. One named session (`--session tiro-e2e`), device pinned by `agent-device.json`
- **E2E secret (blocking):** the unlock secret NEVER enters a `.ad` — flows reference `${UNLOCK_SECRET}`, the npm script injects it from `.agents/secrets.env` as `AD_VAR_UNLOCK_SECRET`. Never run `replay -u` on a script carrying the secret (retired anyway: ADR 0012 never edits `.ad`)
- **E2E pitfalls:** kill/relaunch with `open com.tiroscribe.app --relaunch` (boots straight to the lock gate); `--timeout 400000` is required on replay/test — a flow header `timeout=` does not extend the daemon request deadline; a failed replay that held the device claim leaves session + claim in its own detached daemon (state dir named in the error log): recover with `agent-device --state-dir <dir> close --session tiro-e2e`, or `device status --stale` + `device release --stale` if the owner is dead

### Build & Memory Guardrails (critical)

The dev Mac (24 GB) has hard-frozen when a native build, the Android emulator, Metro and ASR fixtures ran at once. Heavy work is serialized by `scripts/HeavyTask.ts` (one task at a time, waits for free memory) and `scripts/AndroidDev.ts` (build → emulator → Metro, in sequence).

- **Use the pnpm scripts, never the raw tools:** `pnpm android:dev`, `pnpm ios:dev`, or `pnpm heavy <name> <minFreePercent> <command...>` for anything else heavy. Never run `expo run:*`, `gradlew`, `xcodebuild`, `pod install` or extraction of `fixtures-local/` archives (`tar`, `bsdtar`) directly
- **Never run two heavy tasks in parallel,** not even from separate agents or background shells. Wait for the previous one to finish
- **Thresholds:** native build ≥ 40 % free memory, emulator boot ≥ 35 %, Metro/install ≥ 30 %. Check with `memory_pressure` before anything not wrapped by `HeavyTask`
- **Emulator via agent-device:** `agent-device boot` is not wrapped by the guard. Before calling it, check that free memory is ≥ 35 % and that no `HeavyTask` is running (`$TMPDIR/tiro-heavy.lock` absent). `pnpm android:dev` refuses to start while an emulator is running, so use `pnpm start` for Metro only once agent-device has booted one
- **Android ABI:** only `arm64-v8a` is built (Pixel 8 / Apple Silicon emulator). Do not widen `buildArchs` or `reactNativeArchitectures` without asking
- **Never run `pnpm prebuild`, `prebuild:clean`, `clean:native` or `android:fresh` / `ios:fresh` without an explicit request:** `android/` and `ios/` are versioned and would be overwritten
- If a guarded script aborts for lack of memory, report the top consumers it prints and ask the user. Do not retry in a loop or bypass the guard

### Upstream inventory before any export (critical)

Before writing ANY model export script, runner, or quantization recipe: inventory the existing upstream tooling first (optimum-cli / official ExecuTorch examples / maintainer export-recipe repos), and run it against our acceptance criteria (contract, per-token bridge copies, WER, size). Every divergence kept in our own export must be written down with its reason next to the code — never an unexplored « we built our own ».

### Native Coding Style (Swift/Kotlin)

- **Visibility:** ALL members must have explicit modifiers (`public`, `private`, `internal`)
- **Ordering:** Properties (private -> public) -> Initializers -> Methods
- **Testing:** Every iOS test case must have an exact equivalent in Android

---

## CRITICAL DO NOT RULES

### Platform & Environment

- **NO Web/Desktop support** — iOS and Android ONLY
- **NO JSC, V8, or web environments** — Hermes engine exclusively
- **NO legacy React Native versions** — Latest Expo React Native only
- **NO raw audio that leaves the device** — Local-first architecture

### Security & Privacy

- **NO raw PCM to temp file** — Flow MUST be `Mic -> Encrypt Chunk -> Disk`
- **NO unencrypted disk I/O** — All audio encrypted chunked with AES-256-GCM
- **NO PII in logs** — Log only relevant identifiers/state
- **NO timestamps in logs** — Logger handles `dateFormat: 'time'`, never add `new Date()`
- **NO secrets or cryptographic material in logs** — keys, tokens, IVs, signatures stay out
- **NO hardcoded paths** — resolve from config (`AppConfig`) or environment

### Code Structure

- **NO Utils folders** — Logic belongs to classes (Service or Entity)
- **NO test harness grafted into the production entry** — a test harness is a dedicated binary with its own entry point; its code and config live under `tests/`
- **NO standalone functions** — All logic in classes
- **NO Built-in Errors** — Always use custom exceptions with descriptive messages inherited from The project exception base class or the Domain-specific exception base class (e.g., `RecordingException`, `ValidationException`, etc.)
- **NO `*Service` suffix** — Use capability names (e.g., `VoiceCalibration`)
- **NO object literals in classes** — Use `const INITIAL_STATE` or static factory
- **NO `export const` singletons** — Use `Container.camelCase` pattern
- **NO methods on Container** — Passive holder only; no `init()`, `dispose()`, factories
- **NO `useState`/`useEffect` for business logic** — Use Legend-State observables in State classes
- **NO module-level constants** — Every domain constant (including primitives) lives on the class that owns it as a `public static readonly` member (e.g. `AudioSegment.SAMPLES_PER_MS`), never as a free-floating module-level `const`. A constant describing a type lives as a static member of that type. Only wiring (clients, config, instantiation) is allowed at module scope in entrypoints
- **NO tuple returns** — Multiple return values become a named class/interface with one field per value, never a bare `[a, b]`
- **NO inline imports** — All `import` statements at the top of the file, never inside a function body (dynamic `import()` only with strong, explicit justification)
- **NO all-optional types** — A shape where every property is optional describes no real state; use state classes with real fields built by a static factory validated with Zod at the boundary

### React & TypeScript

- **NO React.FC** — Use `interface Props` and return `React.JSX.Element`
- **NO abbreviations** (`pk`, `fk`) — Full words only. Exceptions: `id`, `uid`
- **NO JSDoc for simple methods** — Self-documenting code preferred
- **NO hand-written `interface`/`type` for untrusted payloads** — Define a Zod schema and infer (`z.infer<typeof Schema>`): API responses, form input, any external JSON. Trusted internal domain data uses classes with `readonly` fields + static factory, never bare `type`/`interface` aliases. A dataclass earns its file when it crosses a class boundary or carries domain meaning (options, results) — an internal helper object inside one class stays an inferred object, and trivially derivable metadata is recomputed, never shipped
- **NO data shapes as bare `interface`/`type`** — Every domain data structure is a **dataclass**: a named class with `public readonly` fields, built through the constructor or a static factory **when the factory adds value** (Zod at the boundary, validation, meaningful defaults, computation, shape conversion) — an identity `create()` that only forwards its arguments is banned (`ExecuTorchRunInput.create(...)` is legitimate: it validates dimensions), including options and result payloads passed between classes. `interface`/`type` are reserved for typing third-party shapes and Zod inference (`z.infer<...>`)

### Tooling & Formatting

- **NO terminal formatting** — DO NOT run `pnpm run biome` or `pnpm run lint`. User handles formatting via `Shift+Alt+S`. Exception: `pnpm run naming:check` / `naming:test` are naming guards, not formatting — the agent runs them (see Naming Style)
- **NO ignore Biome errors** — Fix styling, import, or typing issues before finalizing

### Architecture

- **NO top-level `utils` or `i18n`** — Logic in classes; localization in `Localization/`
- **NO direct file imports** — Use domain barrels (`@/Service`, `@/Entity`, etc.)
- **NO backward-compatibility layers** — Until code is ready for release

---

## General

### Architecture
- **Pattern:** MVVM / Domain-Driven Design
- **Local-First:** No raw audio ever leaves the device
- **Dual-Stream Processing:** DSP (measurement) + ASR (transcription) pipelines
- **Two Operating Modes:** Standard (Clinical) vs Incognito (Bunker)
- **Processing Pattern:** "Store now, process later" — background AI on charger
- **NO Real-Time:** Never propose live feedback/transcription — the therapist never looks at the screen during a session; timestamps and streaming features serve post-processing only

### Core Principles
1. **Privacy by Design:** PII anonymized before any storage or transmission
2. **Clinical Neutrality:** Provide measurements, not diagnoses or interpretations
3. **Traceability:** All processing results signed with algorithm/model metadata
4. **Resilience:** Queue-based processing with checkpoint resumption
5. **Maintainability:** One class per file, explicit visibility, no utils folders
6. **Platform Focus:** Latest Expo React Native only, Hermes engine exclusively on iOS and Android — no web, desktop, JSC, V8, or legacy platform support

### Documentation
- Architecture-first approach with `docs/app_design_architecture.md`
- Always consult `docs/app_design_architecture.md` for the complete architectural context and implementation status

---

## Languages

### TypeScript
- **Apply to:** `src/**/*.ts,src/**/*.tsx`
- **Framework:** React Native (Expo) — Latest version only
- **Engine:** Hermes only — No support for JSC, V8, or web environments
- **State Management:** @legendapp/state — Observable-based reactive state
- **Build System:** Metro bundler with TypeScript support
- **Package Manager:** pnpm with workspace configuration
- **Platform Support:** iOS and Android only

### Swift
- **Apply to:** `ios/**/*.swift`
- **Companion:** Kotlin for Android (isomorphic implementation)

### Kotlin
- **Apply to:** `android/**/*.kt`
- **Companion:** Swift for iOS (isomorphic implementation)

---

## Frameworks

### React Native (Expo)
- Latest version only, targeting iOS and Android exclusively
- No web, desktop, or legacy React Native versions

### SecureRecorder (Native Module)
**Zero-Trust Security Rules (CRITICAL)**

#### Encryption Standards (AES-256-GCM)
- **Algorithm:** AES-256-GCM (NoPadding)
- **Chunked Encryption:** Audio MUST be encrypted in independent chunks (~16KB, `EncryptionStream` buffers plaintext to 16 KB before sealing)
- **IV/Nonce:** A unique 12-byte IV MUST be generated for *every* chunk
- **File Format:** `[4-byte length][12-byte IV][Encrypted Data + 16-byte Tag]`
- **Hardware Keys:** Keys must be stored in Keychain/AndroidKeyStore and accessible only after first unlock

#### Memory & Privacy Safety
- **No Unencrypted Disk I/O:** Flow is `Mic -> Encrypt Chunk -> Disk`. Never write raw PCM to a temp file
- **Inference Pattern:** Decrypt chunks in RAM → Reassemble/Stream → Release memory immediately
- **Limits:** Max recording duration: 4 hours. Max file size: ~500MB

#### Isomorphic Implementation Strategy
The iOS (Swift) and Android (Kotlin) implementations MUST be structurally identical.

**Required Isomorphic Classes (One file per class):**
1. `SecureRecorderModule` (Main Entry)
2. `Session` (Orchestrator)
3. `AudioRecorder` (AVAudioEngine / AudioRecord)
4. `EncryptionStream` (Writes chunked sealed boxes)
5. `StreamDecryptionManager` (Reads & decrypts to RAM)
6. `KeyManager` (Keychain / Keystore)
7. `PermissionManager`
8. `RecorderState` (Immutable State)

### Audio Models
- **VAD:** Silero VAD v5 (voice activity detection)
- **ASR:** Whisper Medium (speech recognition)
- **Speaker:** CAM++ (speaker recognition)
- **Pitch:** CREPE (fundamental frequency extraction)

### UI Components
- **Library:** React Native Paper (Material Design 3)
- **Icons:** Lucide Icons
- **Navigation:** expo-router (file-based, `app/`) — `src/Navigation/` is legacy React Navigation and must not be extended
- **Localization:** typesafe-i18n with compile-time validation
- **Typography:** Material Design 3 type scale via `Text variant="..."`

---

## Tools

### Bench artifacts (bench-metrics-v1)
- Every bench run writes its numbers to a standard `metrics.jsonl` (one JSON line per measurement: `run_id`, `metric`, `value`, `unit`, `labels`) plus a `meta.json` (device, models + MD5, protocol, thermal); tensor dumps go to standard `.npy`
- Producers: DevConsole bench cards (`BenchMetricsWriter`), `tools/bench/score_free_decode_v3.py`, `tools/bench/compare_tensors.py --out`
- ALL bench analysis goes through DuckDB SQL (`tools/bench/README.md`): comparisons, aggregations, regression checks, report queries. If a query is missing, add it to the versioned SQL recipes there — NEVER write a one-off Python/JS analysis script, a bespoke binary/JSON format, or manual jq/grep pipelines over `metrics.jsonl`

### Biome
- Unified toolchain for linting and formatting
- Enforces: formatting, naming, imports, visibility
- **Line width: 120 columns** (`lineWidth: 120`), never format or wrap at 80
- **Important:** Do not ignore errors flagged by Biome. Fix styling, import, or typing issues before finalizing code
- **NO Terminal Formatting:** DO NOT run `pnpm run biome` or `pnpm run lint`. The user handles formatting locally via `Shift+Alt+S`. Exception: `pnpm run naming:check` / `naming:test` (naming guards, not formatting) — see the Naming Style section

### MikroORM
- ORM over Expo SQLite (kysely-expo dialect), Doctrine-style: Data Mapper, Unit of Work, Identity Map
- Entities declared with `defineEntity`; rich domain classes `export class X extends XSchema.class`
- Bootstrap once at app start: `Database.initialize({ entities: ENTITY_CLASSES })` — access via `Database.getEntityManager().getRepository(X)`
- One repository per aggregate root (`src/Repository/`); base `AbstractRepository` provides `persist` (upsert), `exists`, `delete`
- Schema sync is additive at launch (`orm.schema.update()`) — no destructive migration

### Jest
- Jest (jest-expo) for TypeScript unit tests, Jest for native modules
- **Every public method has a test.** A public method without a test is a bug in the test suite, not an acceptable gap
- **1 `if` = 1 test:** each branch of a conditional gets its own test with its own assertion — a happy path plus one assertion does not cover an `if`
- **Error paths are behavior:** `catch` blocks, fallbacks, and guard clauses each get a test proving the failure is handled as intended

---

## Standards

### Folder Structure (Domain-Driven)

| Folder | Purpose |
|--------|---------|
| **Api/** | Backend API client, HTTP transport, model resolution, generated types. Import from `@/Api` |
| **Components/** | Shared UI components (dumb, presentational) |
| **Context/** | React context providers |
| **Database/** | Persistence bootstrap: MikroORM singleton, Dayjs mapping |
| **Entity/** | Domain entities (pure data + getters/setters; no I/O) |
| **Exception/** | Custom error types |
| **Localization/** | Locale, translations, `Localization`, `useLocalization` |
| **Navigation/** | Routing and screen types |
| **Security/** | Crypto, secure storage, vault, recovery kit, hardware gate |
| **Service/** | Capabilities (auth, biocode, voice calibration, etc.). No `*Service` suffix |
| **State/** | ViewModels / observable state |
| **Screen/** | Screen components (one per route; dumb, render state + bind events) |
| **theme/** | Colors, semantic status |

- No top-level `utils` or `i18n`. Logic lives in classes; localization in `Localization/`
- Dependency direction: `Screen → State → Service → Entity → Exception`
- Never import from a file directly if a domain barrel exists (`@/Service`, `@/Entity`, etc.)
- **Generated code under `src/Api/generated/` is exempt.** All wrapper/application code must comply.

### Class Structure

- **One Class Per File:** Filename must match class name exactly
  - Constants, enums, interfaces, and module-level exports are ALLOWED in the same file
  - DO NOT move constants/exports to separate files unless they are themselves classes
- **No regex for domain formats:** a data format belongs to the class that owns it (public constants: alphabet, lengths, plus `isValidCode`/`canonicalize`-style helpers); schemas and states delegate to it. Never encode domain knowledge in a regex — the duplicated alphabet/pattern silently drifts.
- **No "Utils" / Standalone Functions:** Logic belongs to a class (Service or Entity)
- **Service Naming:** Use capability names (e.g. `VoiceCalibration`), NEVER append `*Service`
- **No pattern-speak in class names:** never suffix a class with `Gateway`, `Resolver`, `Handler`, `Manager`, `Wrapper`, or similar organizational labels — name the capability it performs
- **Dependency Injection:** Inject via constructor using Interfaces/Types. Never instantiate inside a class
- **Parameter Properties:** When a constructor parameter maps 1:1 to a field, use a TypeScript parameter property (`public readonly name: string`) instead of declaring the field and assigning it in the body. Fields computed in the constructor body keep an explicit declaration. Exception: classes inside `jest.mock()` factories — Babel's mock hoisting forbids parameter properties there
- **No Object Literals in Classes:** Use a `const INITIAL_STATE` or static factory instead
- **No standalone `const` object literals as module-level exports**
  - NEVER: `export const Schema = { ... } as const`
  - ALWAYS: `export class Schema { public static readonly ... }`

### Member Ordering

- **Properties:** Static first, then Instance. Within each: `public → protected → private`, then alphabetically
- **Constructor / Initializers**
- **Methods:** `public → protected → private`, then alphabetically. Getters/Setters are methods
- **One property per statement**
- **Blank line before the final return:** when a function body ends with a `return` preceded by other statements, insert a blank line before it (where possible)

### MVVM / Logic Separation

- **Screen (View):** Dumb components. Render `state$` and bind events only. NO business logic
- **State (ViewModel):** Pure TypeScript classes with `observable` state and methods. No `useState`/`useEffect` for business logic
- **Service:** Stateless classes handling I/O, API, or complex calculations

### React Component Standards

- Typing: Use `interface Props`. Return `React.JSX.Element`. Avoid `React.FC`
- Wrap any component reading Legend-State with `observer()`

### Naming Conventions

| Target | Convention | Example |
|--------|------------|---------|
| Classes, Interfaces, Types | PascalCase | `ConsoleLogger`, `UserRepositoryInterface` |
| Methods, Variables, Params | camelCase | `getUserById`, `primaryKeyColumnName` |
| Primitive constants | SCREAMING_SNAKE_CASE | `MAX_LENGTH`, `PASSWORD_MIN_LENGTH` |
| Singleton instances | `Container.camelCase` | `Container.logger`, `Container.recoveryKit` |
| Enum members | PascalCase | `RecorderState.Recording` |
| Abstract Classes | `Abstract` prefix | `AbstractEntity` |
| Exceptions | `Exception` suffix | `ValidationException` |
| Private backing fields | `_camelCase` | `_state` (behind `get state()`) |
| Generic types | `TName` | `TEntity`, `TId` |

- No abbreviations (`pk`, `fk`). Use full words. Exceptions: `id`, `uid`
- **Typed values keep their full name:** a local or parameter carries its type's full domain name (`cutPhrase` for a `CutPhrase`), never a truncated generic (`input`, `run`, `data`) — shortening the name strips the meaning its type carries
- Do not repeat the folder name in identifiers (e.g. in `Entity/`, use `primaryKey` not `entityPrimaryKey`)
- **No plurals in type names:** a type grouping several things takes a singular role name (`Bootstrap`, never `RuntimeAssets`). Same for directories: `Tool/`, never `Tools/`
- **Booleans read like sentences:** prefix boolean values with `is`/`has` (`isComplete`, `hasOverrides`)
- **Counts read `nb{Item}s`:** a counter is `nbSamples`, `nbWindows`, `nbSegments` — `nb` prefix + plural item, never a `*Count` suffix (`sampleCount`, `windowCount`)
- **Getters carry the verb:** a value getter reads `getExpiresAt()`, never `expiresAt()`; boolean predicates stay `is*`/`has*`
- **Enums over literal unions:** for discriminants/tags, prefer a TypeScript enum (PascalCase members, values = wire tags) over a union of string literals (`ExecuTorchDimensionKind.Constant`, not `'constant'`)
- **Method verbs describe the real contract:** no generic domain verbs — name the destination and the purpose (`fillUntilDelimiter`, not `readNext`). A callee never borrows the caller's vocabulary

### Naming Style — TypeScript first, Symfony to fill the gaps

Precedence: **project rule > TypeScript style guide ([ts.dev/style](https://ts.dev/style)) > Symfony coding standards**. Where the TypeScript guide has a rule, it wins over Symfony; Symfony fills what TypeScript does not cover; an explicit project rule below wins over both. Never transpose Rust idioms. Enforced at AST level by ast-grep (`pnpm run naming:check`, rules in `rules/ts` + `rules/tsx`, fixtures in `rules-tests`), with `tests/Architecture/NamingStyle.test.ts` as a suite-level safety net.

- **Agent self-check:** whenever a task touched `src/**` or `app/**`, the agent runs `pnpm run naming:check` before handing back and fixes every finding. Run `pnpm run naming:test` when files under `rules/` or `rules-tests/` changed.
- **Exceptions:** never a method or class name inside a rule. A legitimate exception is an inline `// ast-grep-ignore: <rule-id>` on the line above, with its reason.
- **Severity:** rules marked *warning* are being migrated; each flips to *error* in the commit that clears its last finding.

| Rule | Source |
|---|---|
| **Visibility** — always explicit `public` / `protected` / `private`, including `public readonly` (Biome `useConsistentMemberAccessibility`). Deviates on purpose from ts.dev, which drops the `public` keyword | project |
| **Immutable data** — a value that never changes is a `public readonly` property read directly (`state.isCharging`, `decision.pace`, `needs.modelId`); no pass-through getter. A method exists only for a private mutable value (`recordingStatus.isRecordingInProgress()`) or a computed one (`paceRules.getPauseAfter(...)`). MikroORM entities keep their get/set. Enforced by ast-grep `no-bare-getter` (+ `-wide`, warning) | project + ts.dev (no pass-through accessors) |
| **`readonly`** — every property never reassigned outside the constructor is `readonly` | ts.dev (review) |
| **Interface names** — no `I` prefix, no `Interface` suffix; the contract is named after its role (`Clock`, `DeviceStateReader`). ast-grep `no-interface-marker` bans `^I[A-Z]` and `Interface$` | ts.dev |
| **Object shapes** — an `interface`, not a `type` alias of an object literal; `type` stays for unions and aliases. ast-grep `object-shape-is-an-interface` (warning) | ts.dev |
| **Private members** — no leading/trailing underscore, no `#private` field. ast-grep `no-underscore-member` | ts.dev |
| **Acronyms** — written as words in declared names (`loadHttpUrl`, `AsrStep`), except platform names (`toISOString`) and CONSTANT_CASE constants. ast-grep `acronym-as-word` (error) | ts.dev |
| **Enum values** — PascalCase (`Pace.Gentle`). Deviates on purpose from ts.dev CONSTANT_CASE | project (review) |
| **`*Kind` suffix** — kept on purpose: domain vocabulary, decision of F. | project (review) |
| **Method verbs** — the `get`/`set`/`has`/`is`/`add`/`remove`/`clear`/`count`/`register` families | Symfony Conventions (review) |
| **Booleans** — a method answering a boolean is `is*`/`has*`/`can*`/`should*`/`supports*`/`contains*`/`exists*`/`equals*` (`getIsIncognito` → `isIncognito`). ast-grep `boolean-method-prefix` (error) | Symfony Conventions |
| **Repositories** — Doctrine style: `findByEmail()`, `findOneById()`, `persist()`, `flush()` | Doctrine ORM (review) |
| **Abstract / exceptions** — `Abstract` prefix for abstract classes (`AbstractMelGeometryOptions`), `Exception` suffix. ast-grep `abstract-prefix` | Symfony Coding Standards |
| **Member order** — public → protected → private, checked by a textual scanner in `NamingStyle.test.ts` (the TS 7 compiler API is no longer exposed) | Symfony Coding Standards |
| **Factories** — a static factory must add value beyond the constructor (validation, meaningful defaults, computation, shape conversion, named variant); an identity `create()` that only forwards its arguments to the constructor is banned — call the constructor. Never `Foo.new()`. ast-grep `no-rust-new-factory`, `no-identity-create-factory` | Symfony + project |
| **Failures** — throw a domain exception (`ModelCache.load` raises `InsufficientMemoryException`); no `try*()` answering a boolean, no `unwrap()`. No rule encodes a method name — an inline `ast-grep-ignore` with its reason instead. ast-grep `no-rust-try-conversion`, `no-rust-unwrap` | Symfony |
| **Conversions** — a verb naming the destination or `getXXX()`, never `into*()` / `as*()`. ast-grep `no-rust-into-conversion`, `no-rust-as-conversion` | Symfony |
| **Rust vocabulary** — `Outcome` → `Result` (`UnitOutcome` → `UnitRunResult`); `borrow`/`lend`/`takeBack` → `reserve`/`release` (`BorrowedModels` → `ReservedModels`, `ModelCache.reserve()`, `releaseReservations()`). ast-grep `no-rust-vocabulary` (warning) | Symfony (Lock component vocabulary) |

Sources (official):
- [Google TypeScript Style Guide](https://ts.dev/style): no marked interfaces, interfaces for object types, `readonly`, no underscore / `#private`, acronyms as words, no pass-through accessors
- [Symfony Coding Standards — Naming Conventions](https://symfony.com/doc/current/contributing/code/standards.html): `Abstract` prefix, `Exception` suffix, one class per file, public → protected → private order
- [Symfony Conventions — Naming a Method](https://symfony.com/doc/current/contributing/code/conventions.html): the `get`/`set`/`has`/`is`/`replace`/`remove`/`clear`/`add`/`register`/`count` method families
- [Doctrine ORM — Working with Objects](https://www.doctrine-project.org/projects/doctrine-orm/en/current/reference/working-with-objects.html): `findBy()`/`findOneBy()` finders, `persist()`/`flush()` Unit of Work semantics

### Inference & pipeline reserved words

One word, one meaning (plan `docs/plan-nommage-inference-pipeline.md` § 1):
**Step** = one step of the pipeline graph; **Run** = the verb execute; **Profile** = the processing
profile; **Runtime** = ExecuTorch; **Asr** = the generic ASR contract; **now** = the time;
**Model** = a loaded inference model; **Job** = one reservation of one queue item, executed once —
the atomic quantity the compute budget grants, prepares and reports on (not the persisted
item, not the step). A folder answers one question, named by a noun, never a verb.
No loose words alone: `Manager`, `Processor`, `Collection`, `Setup`, `Type`.

### Audio pipeline glossary

Two families that must never blend — audio-cutting classes use the `Audio*` prefix, transcript concepts the `Speech*` prefix:

Layout: `src/Pipeline` is split into `Orchestration/` (lifecycle, worker, queue, graph, profile), `Step/` (vad, windowing, asr), `Recording/` (decrypted reading of the encrypted recording), `Cut/` (VAD framing, audio phrase, `CutPhrase`), `Diarize/` (`EncounterDiarizer*`), `ComputeBudget/` (+ `Data/`), `ModelLoading/` and `DeviceState/`; `Clock`, `SystemClock` and `PipelineTimings` stay at the root — consumers import from `@/Pipeline`.

- **VAD window**: the streaming unit (512 samples @ 16 kHz) framed by `VadWindowFramer`; its size comes from the VAD model config (`vad_args.window_samples`)
- **Audio phrase** (`AudioPhrase`, `AudioPhraseVoiceLog`, `AudioPhraseSplitPoint`, `AudioPhraseWindow`): the spoken phrase the `AudioCutter` assembles between two cut boundaries — bounded by real pauses, or split at its quietest frame when it outgrows `AudioCutterPolicy.maxRunMs` — the ASR's frozen encoder input
- **CutPhrase**: the audio handed to ONE ASR inference call — one audio phrase flushed at a cut boundary
- **SpeechTurn** (`src/Entity`): one transcribed utterance (text + stream bounds + speaker label) persisted with the transcription — transcript-level concept, never an audio object

### Logging

- Use `AppLogger` instance via DI
- No timestamps. The logger handles `dateFormat: 'time'`. Never add `new Date()`
- No PII in logs. Log only relevant identifiers/state

### Service Container

All runtime singleton instances live in `src/Core/Container.ts`, registered as class-keyed factories:

- **Access:** `Container.get(AudioFileEncryptor)` — classes register themselves at the bottom of their file (`Container.register(X, () => new X(...))`)
- **No `export const` singletons:** Never export a singleton as a module-level `const`. Use Container
- **Constants live on their owning class** as `public static readonly` members (`AudioSegment.SAMPLES_PER_MS`) — not in domain files as free `CONSTANT_CASE`, and never on `Container`
- **Constructor injection preferred:** For testability, classes should receive dependencies via constructor params
- **No methods on Container:** It is a passive holder. Registration side effects only, in the classes' own files
- **Property naming:** camelCase, no prefixes. `logger` not `appLogger`

### Documentation

- **No JSDoc** for self-explanatory methods, constructors, or properties
- Use JSDoc **only** for: class-level purpose, complex business logic, `@throws`, public API boundaries
- Prefer **self-documenting code** over comments
- **Concise comments:** a comment is ONE short line, never a paragraph. If it needs more, the code is not decomposed enough — extract a method or a variable with a name that says it. No narrative, no restating what the code does line by line, no multi-line essays
- **A large block of comments signals poor decomposition:** extract a named method instead of commenting further — a good name replaces the explanation. Legitimate comments: `// SAFETY:`, pedagogical `// TODO`, formal JSDoc, and non-obvious invariants (1-2 lines)
- Exception messages should be clear and descriptive

### Repository & Persistence (Doctrine-style)

- **Rich entities:** derived behavior lives on entities (`isActive()`, `getCostUsd()`-style getters), not in query classes or free functions
- **One repository per aggregate root:** a repository covers an aggregate and its graph (`Encounter` → transcriptions, prosody metrics), not a table. Only the owning repository touches the database for its aggregate
- **Named classes over anonymous shapes:** no bare `type`/`interface` aliases for domain data, no positional-argument constructor bursts — named classes, `readonly` fields; a static factory only when it adds value beyond the constructor

---

## Security

### Audio Encryption
- AES-256-GCM chunked encryption (native)
- Chunked format: `[Size 4B][IV 12B][Ciphertext + Tag]` per block

### Key Storage
- Hardware-backed Keychain (iOS) / AndroidKeyStore (Android)

### Biocode Protocol
- **Projection vectorielle** (décision 28/10/2026, remplace `Hash(SpeakerVector + Salt)`) : `Biocode = ProjectionMatrix × SpeakerVector`, matrice dérivée du secret thérapeute (`ProjectionMatrixFactory` via master key)
- Matching multi-séances par similarité cosinus (`Biocode.similarityTo`) ; anonymisation préservée — sans la matrice, le biocode n'est pas ré-identifiable

### Anonymization
- 3-layer approach: BERT + Heuristics + Temporal Fuzzing

---

## Data & Storage

### Primary Database
- Expo SQLite via MikroORM v7 (kysely-expo dialect)

### File Storage
- Expo FileSystem for encrypted audio (.dat files, EncryptionStream format)

### Preferences
- Expo SecureStore for sensitive configuration

### Schema
- Domain-driven entities: Encounter, Transcription, ProsodyMetrics, etc.

### Time Unit
- Integer milliseconds for all durations and timestamps
