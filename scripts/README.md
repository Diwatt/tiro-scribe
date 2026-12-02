# scripts

Developer tooling behind the `package.json` scripts, run as `node scripts/<Path>`.
`scripts/package.json` declares the module type, so Node runs every file as an ES
module and strips the TypeScript types itself: no build step.

## Layout

| Path | Role |
|---|---|
| `Checkout.ts` | The paths of the checkout: root, `android/`, golden directory, build stamp file. Import it instead of resolving `import.meta.dirname` chains. |
| `HeavyTask.ts` | Host memory guard: one heavy task at a time, and only with enough free memory (`pnpm heavy`). |
| `AdbTarget.ts` | One resolved adb endpoint, shared by the doctor and the E2E guards. |
| `DeviceDoctor.ts` | Bench plumbing outside agent-device (`pnpm dev <sub>`). |
| `AndroidDev.ts` | Android dev run: build, emulator, Metro, in sequence (`pnpm android:dev`). |
| `patch-mikroorm.pl` | Regenerates the MikroORM pnpm patches at each bump. |
| `E2e/` | The flows and their guards. `E2eCommand.ts` runs one of them and chains the guards; the others stamp the bundle, push the golden and watch the device log. |
| `Proof/` | The release proofs: `pnpm proof:android`, `pnpm proof:bundle`. |
| `Api/` | The API client generator (`pnpm generate:api`, with its isolated toolchain) and the mock API server (`pnpm mock:server`). |

## Conventions

- One class per file, explicit visibility. The command line entry stays guarded
  by `process.argv[1] === import.meta.filename`, so a test imports the class alone.
- Node only strips the types: no `enum`, no parameter properties.
- Tests live in `tests/Scripts/` and mirror these folders.
- A `package.json` script stays a one-liner over a class here. Sequencing, exit
  statuses and secrets belong to the class, never to the script line.
- Preview an E2E run without touching the device:
  `node scripts/E2e/E2eCommand.ts android suite --dry-run`.
