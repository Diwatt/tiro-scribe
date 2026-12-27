# Tiro Scribe

---

## AI Assistant Workflow

### Project Context & Memory

At the start of any task, read in this order:
1. agentmemory: `memory_recall` with a query starting with `tiro-scribe` plus the task

Where things go:
- agentmemory: working memory shared across threads. At the end of every thread or significant task,
  save a `[tiro-scribe][handoff]` entry (done, remaining, files touched, open questions).
  Save `[tiro-scribe][decision]` and `[tiro-scribe][gotcha]` entries when they arise.
- Parallel threads: before touching files mentioned in a recent handoff, re-run `memory_smart_search`.

agentmemory writes are local and are not covered by the per-action "go" of the Delivery boundary section.
Never save patient or session data (names, transcripts, audio content, fixtures), secrets, or cryptographic
material: consolidation is processed by an external LLM provider.

Stay concise: no code duplication, only the decisions and their rationale.

### Code exploration (CLI)

Explore from the CLI before opening files — never load a big file or a dump when a query answers it:
1. Locate symbols and relationships with `cgc` (CodeGraphContext, local graph index; global config in
   `~/.codegraphcontext`, per-project excludes in `.cgcignore`): `cgc find name <Symbol>` (definition +
   import sites), `cgc analyze callers|calls <function>`, `cgc analyze deps|tree <target>`,
   `cgc find pattern|content <text>`. Prefer `find name` / `analyze callers` over a broad grep.
2. Structure with `ast-grep` (devDependency, run it as `pnpm exec ast-grep`; a bare `scan` runs the
   naming rules, use `run`): e.g. `pnpm exec ast-grep run -l tsx -k 'class_declaration' src/Pipeline`
   (other kinds: `method_definition`, `import_statement`…; `-l swift` / `-l kotlin` work the same).
3. Then read only the useful lines of what matched (line ranges; large files already come back as outlines).
4. `rg` last, for raw text only: strings, comments, configs, log lines.

If the index looks stale after a large refactor, resync with `cgc update` (full rebuild:
`cgc index . --force`, ~6 min on this repo).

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

### Device, bench and E2E (agent-device)

`agent-device` is the only way in: every device interaction (app UI, bench runs, E2E) goes through it — usage lives in the CLI itself (`agent-device help workflow`, plus `help react-native`, `help debugging`, `help gestures`; read the matching guide before a new kind of interaction). Android package: `com.tiroscribe.app`.

- **E2E (`e2e/flows/*.ad`):** one versioned `.ad` per scenario — suite `pnpm e2e`, single flow `pnpm e2e:one e2e/flows/<name>.ad`; session `--session tiro-e2e`, device pinned by the target's `agent-device.<target>.json`
- **E2E secret (blocking):** the unlock secret NEVER enters a `.ad` — flows reference `${UNLOCK_SECRET}`, injected from `.agents/secrets.env` as `AD_VAR_UNLOCK_SECRET`. Never run `replay -u` on a script carrying the secret
- **Device doctor (`pnpm dev <sub>`)**: bench plumbing only (`report`, `mem`, `thermal`, `pool`, `card`/`pull`) — device interaction stays with agent-device
- **Vault before DevConsole:** never open `/main` or the `/dev-console` deep link before onboarding finalize — a deep link skips the boot gate, so the console would resolve a keyless database; an interrupted vault is wiped at boot (it is empty by construction), which restarts onboarding and drops the armed synthetic microphone. Finish the wizard first, then drive the console

### Build & Memory Guardrails (critical)

The dev Mac (24 GB) has hard-frozen when a native build, the Android emulator, Metro and ASR fixtures ran at once. Heavy work is serialized by `scripts/HeavyTask.ts` (one task at a time, waits for free memory) and `scripts/AndroidDev.ts` (build → emulator → Metro, in sequence).

- **Use the pnpm scripts, never the raw tools:** `pnpm android:dev`, `pnpm ios:dev`, or `pnpm heavy <name> <minFreePercent> <command...>` for anything else heavy. Never run `expo run:*`, `gradlew`, `xcodebuild`, `pod install` or extraction of `fixtures-local/` archives (`tar`, `bsdtar`) directly
- **Never run two heavy tasks in parallel,** not even from separate agents or background shells. Wait for the previous one to finish
- **Thresholds:** native build ≥ 40 % free memory, emulator boot ≥ 35 %, Metro/install ≥ 30 %. Check with `memory_pressure` before anything not wrapped by `HeavyTask`
- **Emulator via agent-device:** `agent-device boot` is not wrapped by the guard. Before calling it, check that free memory is ≥ 35 % and that no `HeavyTask` is running (`$TMPDIR/tiro-heavy.lock` absent). Boot only the `Pixel_8` AVD with `hw.ramSize=4096` (MB, no suffix — a `4G` value is silently ignored): a 2 GB AVD gets the ASR bundle killed by lmkd right after model load. `pnpm android:dev` refuses to start while an emulator is running, so use `pnpm start` for Metro only once agent-device has booted one
- **Android ABI:** only `arm64-v8a` is built (Pixel 8 / Apple Silicon emulator). Do not widen `buildArchs` or `reactNativeArchitectures` without asking
- **Never run `pnpm prebuild`, `prebuild:clean`, `clean:native` or `android:fresh` / `ios:fresh` without an explicit request:** `android/` and `ios/` are versioned and would be overwritten
- **iOS linking of `tiro-dsp`:** never remove `s.user_target_xcconfig` `-Wl,-no_compact_unwind` from `modules/tiro-dsp/TiroDsp.podspec` — the precompiled Rust std still references `_rust_eh_personality` even with `panic = "abort"`, and ld64 refuses a fourth personality routine next to Swift, C++ and ObjC in compact unwind. Prove a link change with `nm -u` on `libtiro_dsp.a` and a plain Xcode build (no `XCODE_XCCONFIG_FILE`)
- If a guarded script aborts for lack of memory, report the top consumers it prints and ask the user. Do not retry in a loop or bypass the guard

### Upstream inventory before any export (critical)

Before writing ANY model export script, runner, or quantization recipe: inventory the existing upstream tooling first (optimum-cli / official ExecuTorch examples / maintainer export-recipe repos), and run it against our acceptance criteria (contract, per-token bridge copies, WER, size). Every divergence kept in our own export must be written down with its reason next to the code — never an unexplored « we built our own ».

### Native Coding Style (Swift/Kotlin)

- **Isomorphic:** the iOS (Swift) and Android (Kotlin) implementations MUST be structurally identical — one file per class, same class names on both sides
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
- **NO lifecycle methods on Container** — Passive holder: only `register`, `get`, `factory`, `renew`; no `init()`, `dispose()`, and it never owns a working object's end of life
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
- **NO data shapes as bare `interface`/`type`** — Every domain data structure is a **dataclass**: a named class with `public readonly` fields, built through the constructor or a static factory **when the factory adds value** (Zod at the boundary, validation, meaningful defaults, computation, shape conversion) — a static method that only forwards its arguments is banned whatever its name (`ExecuTorchRunInput.create(...)` is legitimate: it validates dimensions), including options and result payloads passed between classes. `interface`/`type` are reserved for typing third-party shapes, Zod inference (`z.infer<...>`) and discriminated unions of dataclasses (`type PaceDecision = GrantedPace | WaitingPace | RefusedPace`)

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

### Documentation
- Architecture-first approach with `docs/app_design_architecture.md`
- Always consult `docs/app_design_architecture.md` for the complete architectural context and implementation status

---

## Tools

### Bench artifacts (bench-metrics-v1)
- Bench numbers go to the standard `metrics.jsonl` + `meta.json` (format and producers: `tools/bench/README.md`); ALL bench analysis goes through the versioned DuckDB SQL recipes there — never a one-off analysis script, a bespoke format, or manual jq/grep over `metrics.jsonl`. A missing query gets added to the recipes

### Biome
- **NO Terminal Formatting:** DO NOT run `pnpm run biome` or `pnpm run lint`. The user handles formatting locally via `Shift+Alt+S`. Exception: `pnpm run naming:check` / `naming:test` (naming guards, not formatting) — see the Naming Style section
- **Important:** Do not ignore errors flagged by Biome. Fix styling, import, or typing issues before finalizing code

### MikroORM
- ORM over Expo SQLite (kysely-expo dialect), Doctrine-style: Data Mapper, Unit of Work, Identity Map
- Entities declared with `defineEntity`; rich domain classes `export class X extends XSchema.class`; bootstrap once at app start: `Database.initialize({ entities: ENTITY_CLASSES })`, access via `Database.getEntityManager().getRepository(X)`
- One repository per aggregate root (`src/Repository/`); base `AbstractRepository` provides `persist` (upsert), `exists`, `delete`
- Versioned migrations (`SchemaMigrator`, `PRAGMA user_version`) run at boot, then additive sync `orm.schema.update()` — no destructive migration

### Jest
- **Every public method has a test.** A public method without a test is a bug in the test suite, not an acceptable gap
- **1 `if` = 1 test:** each branch of a conditional gets its own test with its own assertion — a happy path plus one assertion does not cover an `if`
- **Error paths are behavior:** `catch` blocks, fallbacks, and guard clauses each get a test proving the failure is handled as intended

---

## Standards

### Folder Structure (Domain-Driven)

| Folder | Purpose |
|--------|---------|
| **Api/** | Backend API client, HTTP transport, model resolution, generated types. Import from `@/Api` |
| **Components/** | Shared UI components (dumb, presentational), grouped by role: `Brand/`, `Primitives/`, `Controls/`, `Layout/`, `DataDisplay/`, `Feedback/`, `Form/`, `Status/`, `Patient/`. Import from `@/Components` |
| **Context/** | React context providers |
| **Database/** | Persistence bootstrap: MikroORM singleton, Dayjs mapping |
| **Entity/** | Domain entities (pure data + getters/setters; no I/O) |
| **Exception/** | Custom error types |
| **Localization/** | Locale, translations, `Localization`, `useLocalization` |
| **Navigation/** | Routing and screen types |
| **Security/** | Crypto, secure storage, vault, recovery kit, hardware gate |
| **Service/** | Capabilities (auth, biocode, voice calibration, etc.). No `*Service` suffix |
| **State/** | ViewModels / observable state |
| **ViewData/** | Screen view data (formatters, labels, dataclasses derived from entities and locale; no React). Import from `@/ViewData` |
| **Screen/** | Screen components (one per route; dumb, render state + bind events) |
| **theme/** | Colors, semantic status |

- No top-level `utils` or `i18n`. Logic lives in classes; localization in `Localization/`
- Dependency direction: `Screen → State → Service → Entity → Exception`
- Never import from a file directly if a domain barrel exists (`@/Service`, `@/Entity`, etc.)
- **Exception `Entity/` / `Repository/` → `InferenceModel/`:** import the class's sub-path (`@/InferenceModel/SpeakerRecognition/SpeakerModelContract`), never the barrel — the barrel pulls `VoiceCalibrator` → `Service` and the cycle leaves entity classes `undefined` at `MikroORM.init`.
- **Service barrel → ViewData/Components forbidden:** never re-export from `src/Service/index.ts` a class that imports `@/ViewData` or `@/Components` — `Pipeline` imports `@/Service`, so the cycle `Pipeline → Service → ViewData → Kit → Pipeline` leaves shared enums (`ProsodyMeasureKind`) `undefined`. Import that class by its sub-path.
- **Generated code under `src/Api/generated/` is exempt.** All wrapper/application code must comply.

### Rôles et noms (toute arborescence de domaine)

Un seul principe : **le nom dit ce que la classe fait ou ce qu'elle contient**, sans ouvrir le fichier. Test : à partir du nom, on devine la méthode publique principale. Sinon, renommer.

Trois catégories, chacune définie par un critère vérifiable :

| Catégorie | Critère | Où | Container |
|---|---|---|---|
| **Acteur** | sans état, injecté | racine du dossier | oui |
| **Objet de travail** | état mutable le temps d'une passe, créé par un acteur | racine du dossier | `factory` |
| **Valeur** | uniquement des champs `readonly` (ast-grep `value-is-immutable`) | `Value/` (jamais `Data/`) | non |

- **Acteur** : le mot idiomatique du domaine quand il existe (`Throttle`, `PacePolicy`, `StepQueue`, `TranscriptCollator`), sinon un nom construit sur l'action réelle (`WordAligner`, `TherapistVoiceReferenceLoader`). Pas de « -er » obligatoire. `Resolver`, `Loader`, `Reader` sont acceptés quand c'est l'action réelle. Mots creux bannis (fourre-tout) : `Manager`, `Handler`, `Processor`, `Helper`, `Util`, `Service`, `Collection`, `Setup`, `Gateway`, `Gate`.
- **Objet de travail** : nommé par ce qu'il contient ou construit (`UnclaimedTrackWords`, `TurnAssembler`, `AudioPhraseVoicing`). L'acteur en obtient une instance fraîche par passe avec `Container.factory(X)` (jamais `Container.get`, qui est le singleton) et porte sa fin de vie.
- **Valeur** : nommée par la chose. Le préfixe dit le rôle de la donnée, pas l'étape qui l'a produite (`VariantReading`, `WordVariant`) ; un préfixe d'étape seulement quand deux formes du même sujet coexistent (`ComparedWord` → `CollatedWord`). Une décision à plusieurs issues est une union discriminée de dataclasses sur un champ `verdict` (`PaceDecision = GrantedPace | WaitingPace | RefusedPace`), jamais des champs nullables gardés par des `throw`.
- **Contrats d'injection = des classes** : tout collaborateur injecté au constructeur est une classe (acteur, ou objet de travail) — jamais un `type`, une `interface` (même callable) ni un objet littéral anonyme. Une factory qui ne construirait que cette forme devient l'acteur lui-même (`LlmRunnerLoader`, `LlmChatTemplateReader`).
- Un dossier de domaine qui dépasse une poignée de classes livre un `README.md` (anglais) : acteurs dans l'ordre d'appel, objets de travail, puis valeurs groupées. Modèle : `src/Pipeline/Collation/README.md`.

### Class Structure

- **One Class Per File:** Filename must match class name exactly
  - Constants, enums, interfaces, and module-level exports are ALLOWED in the same file
  - DO NOT move constants/exports to separate files unless they are themselves classes
- **No regex for domain formats:** a data format belongs to the class that owns it (public constants: alphabet, lengths, plus `isValidCode`/`canonicalize`-style helpers); schemas and states delegate to it. Never encode domain knowledge in a regex — the duplicated alphabet/pattern silently drifts.
- **Persisted file formats live in their store:** version constant, schema and read/write I/O stay in the class that owns the file, like `DatabaseKeyfileStore` — never a separate `Value/` class for the file envelope.
- **No "Utils" / Standalone Functions:** Logic belongs to a class (Service or Entity)
- **Service Naming:** Use capability names (e.g. `VoiceCalibration`), NEVER append `*Service`
- **No pattern-speak in class names:** never suffix a class with a catch-all label (`Manager`, `Handler`, `Processor`, `Helper`, `Gateway`, `Gate`) — name what it does (e.g. `AutoStartDecision`, not `AutoStartGate`). A real action stays (`Resolver`, `Loader`, `Reader`). See « Rôles et noms »
- **Dependency Injection:** Inject via constructor using Interfaces/Types. Never instantiate a collaborator inside a class — values and working objects (« Rôles et noms ») are the exception
- **Parameter Properties:** When a constructor parameter maps 1:1 to a field, use a TypeScript parameter property (`public readonly name: string`) instead of declaring the field and assigning it in the body. Fields computed in the constructor body keep an explicit declaration. Exception: classes inside `jest.mock()` factories — Babel's mock hoisting forbids parameter properties there
- **No Object Literals in Classes:** Use a `const INITIAL_STATE` or static factory instead
- **Value transitions:** an immutable Value exposes its own withers for the fields it owns (`SpeakerLabeledPhrase.withDeducedSpeaker`, `SpeechTurn.withAttribution`); a caller never replays the constructor to change a field. No generic base-class `with(...)` — it would weaken the typing and silently drop computed fields
- **No standalone `const` object literals as module-level exports**
  - NEVER: `export const Schema = { ... } as const`
  - ALWAYS: `export class Schema { public static readonly ... }`

### Member Ordering

- **Properties:** Static first, then Instance. Within each: `public → protected → private`, then alphabetically
- **Constructor / Initializers**
- **Methods:** `public → protected → private`, then alphabetically. Getters/Setters are methods
- **One property per statement**
- **Blank lines for readability:** insert a blank line before the final `return`, and between groups of statements that are not directly related.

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
- **No vague verbs:** `settle` is banned — it names no concrete move. Use the verb naming the actual action instead: `consume` (a probe or a duty-cycle debt consumed once), `resolve`/`complete` (an awaiter), `finalize`/`assign` (a domain computation)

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
- **Method verbs** — the `get`/`set`/`has`/`is`/`add`/`remove`/`clear`/`count`/`register` families | Symfony Conventions (review)
| **`Of` suffix** — only after `get`: `getWordsOf(text)`, `getCosineOf(a, b)`, never a bare noun `cosineOf()` / `transcriptOf()` (Rust style). A verb drops the `Of`: `updateCursor(id)`, `isCold(state)`, never `updateCursorOf` / `isColdOf`. A logic method takes the verb of its action (`collate`, `align`, `measure`, `load`). ast-grep `no-of-without-get` (error) | project (08/12) |
| **Booleans** — a method answering a boolean is `is*`/`has*`/`can*`/`should*`/`supports*`/`contains*`/`exists*`/`equals*` (`getIsIncognito` → `isIncognito`). ast-grep `boolean-method-prefix` (error) | Symfony Conventions |
| **Repositories** — Doctrine style: `findByEmail()`, `findOneById()`, `persist()`, `flush()` | Doctrine ORM (review) |
| **Abstract / exceptions** — `Abstract` prefix for abstract classes (`AbstractMelGeometryOptions`), `Exception` suffix. ast-grep `abstract-prefix` | Symfony Coding Standards |
| **Member order** — public → protected → private, checked by a textual scanner in `NamingStyle.test.ts` (the TS 7 compiler API is no longer exposed) | Symfony Coding Standards |
| **Factories** — a static factory must add value beyond the constructor (validation, meaningful defaults, computation, shape conversion). A private constructor plus a static method that only forwards its arguments is banned whatever its name (`create`, `of`, `forWords`…) — make the constructor public and call it. A named variant passing constants is fine (`ExecuTorchDimension.constant(...)`). Never `Foo.new()`. ast-grep `no-rust-new-factory`, `no-identity-static-factory` | Symfony + project |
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
the atomic quantity the throttle grants, prepares and reports on (not the persisted
item, not the step). A folder answers one question, named by a noun, never a verb.
No loose words alone: `Manager`, `Processor`, `Collection`, `Setup`, `Type`.

### Audio pipeline glossary

Two families that must never blend — audio-cutting classes use the `Audio*` prefix, transcript concepts the `Speech*` prefix:

Layout: `src/Pipeline` is split into `Orchestration/` (lifecycle, worker, queue, graph, profile), `Step/` (vad, windowing, asr), `Recording/` (decrypted reading of the encrypted recording), `Cut/` (VAD framing, audio phrase, `CutPhrase`), `Diarize/` (`EncounterDiarizer*`), `Collation/` (reference transcript against the native tracks), `Throttle/`, `ModelLoading/`, `DeviceState/`, `Background/` and `Live/`, each with its `Value/`; `Clock` and `SystemClock` stay at the root — consumers import from `@/Pipeline`.

- **VAD window**: the streaming unit (512 samples @ 16 kHz) framed by `VadWindowFramer`; its size comes from the VAD model config (`vad_args.window_samples`)
- **Audio phrase** (`AudioPhrase`, `AudioPhraseVoiceLog`, `AudioPhraseSplitPoint`, `AudioPhraseWindow`): the spoken phrase the `AudioCutter` assembles between two cut boundaries — bounded by real pauses, or split at its quietest frame when it outgrows `AudioCutterPolicy.maxRunMs` — the ASR's frozen encoder input
- **CutPhrase**: the audio handed to ONE ASR inference call — one audio phrase flushed at a cut boundary
- **SpeechTurn** (`src/Entity`): one transcribed utterance (text + stream bounds + speaker label) persisted with the transcription — transcript-level concept, never an audio object

### Step policies

A policy that concerns one step lives on the `Step` contract (`isEnabledFor(therapist)`), never as a
`StepKey` branch in `StepQueue` or `PipelineWorker`; `tests/Architecture/StepGraphNeutrality.test.ts` guards it.

### Logging

- Use `AppLogger` instance via DI
- No timestamps. The logger handles `dateFormat: 'time'`. Never add `new Date()`
- No PII in logs. Log only relevant identifiers/state

### Service Container

All runtime singleton instances live in `src/Core/Container.ts`, registered as class-keyed factories:

- **Access:** `Container.get(AudioFileEncryptor)` for the singleton, `Container.factory(X)` for a fresh working object — classes register themselves at the bottom of their file (`Container.register(X, () => new X(...))`)
- **Working objects:** `Container.factory(X)` returns `() => X`, a fresh instance on every call that never touches the singleton cache; `Container.get(X)` stays the app-wide singleton
- **No `export const` singletons:** Never export a singleton as a module-level `const`. Use Container
- **Constants live on their owning class** as `public static readonly` members (`AudioSegment.SAMPLES_PER_MS`) — not in domain files as free `CONSTANT_CASE`, and never on `Container`
- **Constructor injection preferred:** For testability, classes should receive dependencies via constructor params
- **No `Container.get` in a parameter default:** every constructor dependency is required and the class's own `Container.register` supplies it; a default module facade stays allowed when documented with `// SAFETY:`
- **No lifecycle methods on Container:** It stays a passive holder — only `register`, `get`, `factory`, `renew`; no `init()`/`dispose()`. Registrations live in the classes' own files
- **Property naming:** camelCase, no prefixes. `logger` not `appLogger`
- **Single-flight initialization:** a process-wide singleton with side effects (database, ORM, native connection) shares its in-flight boot promise — concurrent callers resolve the same instance, and a failed boot clears the promise so the next attempt retries (`Database.initialize`)

### Documentation

- **No JSDoc** for self-explanatory methods, constructors, or properties
- Use JSDoc **only** for: class-level purpose, complex business logic, `@throws`, public API boundaries
- Prefer **self-documenting code** over comments
- **Concise comments:** five lines at most above a class, two above a member (ast-grep `jsdoc-max-lines`, warning until cleaned). The specification lives in the tests and `docs/`, not in a JSDoc; measured figures (fixture counts, benchmark numbers) go to `docs/`. English only (ast-grep `no-french-comment`). A comment is ONE short line, never a paragraph. If it needs more, the code is not decomposed enough — extract a method or a variable with a name that says it. No narrative, no restating what the code does line by line, no multi-line essays
- **A large block of comments signals poor decomposition:** extract a named method instead of commenting further — a good name replaces the explanation. Legitimate comments: `// SAFETY:`, pedagogical `// TODO`, formal JSDoc, and non-obvious invariants (1-2 lines)
- Exception messages should be clear and descriptive

### Repository & Persistence (Doctrine-style)

- **Rich entities:** derived behavior lives on entities (`isActive()`, `getCostUsd()`-style getters), not in query classes or free functions
- **One repository per aggregate root:** a repository covers an aggregate and its graph (`Encounter` → transcriptions, prosody metrics), not a table. Only the owning repository touches the database for its aggregate
- **Named classes over anonymous shapes:** no bare `type`/`interface` aliases for domain data, no positional-argument constructor bursts — named classes, `readonly` fields; a static factory only when it adds value beyond the constructor

---

## Security

### Capture source (SecureRecorder, critical)
- System AGC only: `AudioSource.MIC` (Android) / `.default` (iOS) — NEVER `AudioSource.UNPROCESSED` or `.measurement`: without the system AGC the mic reads at the noise floor and voice calibration detects no speech

### Audio Encryption (SecureRecorder, critical)
- AES-256-GCM (NoPadding): audio MUST be sealed in independent chunks (~16 KB), a unique 12-byte IV for *every* chunk
- Flow MUST be `Mic -> Encrypt Chunk -> Disk` — never raw PCM on disk; decryption happens in RAM (reassemble/stream, then release memory immediately)
- Keys: hardware-backed Keychain (iOS) / AndroidKeyStore (Android), accessible only after first unlock
- Format, chunk size and recording limits live in the code (`SealedAudioBlock`, `Limit`, Swift and Kotlin)

### Time Unit

- Integer milliseconds for all durations and timestamps
