# tiro-dsp

Expo module exposing the shared pure-Rust DSP core to iOS and Android:

- `measureVoicePeriodicityDb` — smoothed cepstral peak prominence (CPPS),
  window 50 ms / hop 5 ms / FFT 1024, Theil-Sen trend and parabolic peak;
- `measureHighFrequencyEnergyRatioDb` — eGeMAPS alpha ratio (LTAS high/low band
  energy over voiced frames), window 20 ms / hop 10 ms / FFT 512;
- `computeMelFilterBank` — Kaldi-style fbank (80 bands, Povey window, DC removal,
  preemphasis, HTK mel triangles, log mel energies);
- `computeLogMelSpectrogram` — NeMo log-mel spectrogram (128 bands, centered
  zero-padded STFT, symmetric Hann window, Slaney mel triangles, log guard
  2^-24 offset, per-band mean/variance normalization);
- `computeAsrMelInput` — Parakeet encoder mel input (variant A): the same
  NeMo log-mel normalized per band on the real frames then zero-padded to
  2800 frames, returned with the real frame count;
- `pickNextWhisperToken` — next Whisper token choice (timestamp grammar,
  suppression tables, exact f64 confidence), synchronous;
- `prepareAsrInput` — Whisper segment conditioning (level toward -20 dBFS,
  soft-knee limiting, padding to 480 000 samples, range check), synchronous;
- `buildAsrTurns` — TDT post-processing: words on the 80 ms grid from
  SentencePiece pieces and frame indexes, turns split on a 500 ms pause or
  `. ? !`, synchronous.

The prosody algorithms are ported value-for-value from the TypeScript measurers
in `src/Pipeline/Prosody/SpeechTurn/Calculator/` (parity `< 1e-5 dB`). The mel
algorithms delegate windowing, FFT, mel filter banks and log energies to the
pure-Rust `kaldi-fbank` crate; parity against the golden fixtures is `< 1e-3`
for Kaldi fbank (realfft vs kissfft rounding on near-silence bins), `< 1e-4`
for NeMo `melRaw`/`melNormalized` and `< 1e-6` for the Slaney filter matrices.

## Layout

| Path | Role |
|---|---|
| `rust/` | pure-Rust crate `tiro-dsp` (`rustfft`, UniFFI bindings) |
| `rust/src/prosody/voice_periodicity_analyzer.rs` | CPPS algorithm |
| `rust/src/prosody/high_frequency_energy_analyzer.rs` | alpha-ratio algorithm |
| `rust/src/mel/mel_frame_extractor.rs` | reusable frame extraction over `kaldi-fbank`'s `FbankComputer` |
| `rust/src/mel/kaldi_mel_filter_bank.rs` | Kaldi mel filter bank configuration |
| `rust/src/mel/nemo_log_mel_spectrogram.rs` | NeMo log-mel configuration + per-band normalizer |
| `rust/src/whisper/` | Whisper input conditioning + next-token rules (`rust/src/whisper/README.md`) |
| `rust/src/parakeet/` | Parakeet TDT post-processing: word grid + turns (`rust/src/parakeet/README.md`) |
| `ios/Generated/` | UniFFI-generated Swift bindings + C header/modulemap |
| `ios/TiroDsp.xcframework` | prebuilt static library slices (device + simulator) |
| `ios/TiroDspModule.swift` | Expo Module Swift wrapper |
| `android/src/main/java/uniffi/tiro_dsp/` | UniFFI-generated Kotlin bindings |
| `android/src/main/jniLibs/arm64-v8a/libtiro_dsp.so` | prebuilt Android library |
| `android/src/main/java/expo/modules/tirodsp/TiroDspModule.kt` | Expo Module Kotlin wrapper |
| `src/index.ts` | TypeScript facade (`requireOptionalNativeModule('TiroDsp')`) |
| `xtask/` | Rust build orchestrator (sequential cross-target build, bindings, xcframework, checksums) |
| `rust-artifacts.sha256` | checksums of the generated artifacts |

## Building the native artifacts

```sh
rustup target add aarch64-apple-ios aarch64-apple-ios-sim aarch64-linux-android
cargo install cargo-ndk --locked
cargo run --manifest-path modules/tiro-dsp/xtask/Cargo.toml --release
```

Without the Android NDK, `-- --ios-only` builds the two iOS slices, the
UniFFI bindings and the xcframework alone (the CI iOS job uses it before
`pod install`).

The xtask builds each target sequentially, regenerates the UniFFI Swift and
Kotlin bindings with the crate's own `uniffi-bindgen` binary (version pinned in
`rust/Cargo.lock`), assembles `ios/TiroDsp.xcframework` and refreshes
`rust-artifacts.sha256`. The generated outputs (`ios/Generated/`,
`ios/TiroDsp.xcframework/`, `android/src/main/jniLibs/`,
`android/src/main/java/uniffi/`) are gitignored; `rust-artifacts.sha256` is
committed to pin the expected hashes. Run the xtask after cloning and before
`pod install` or a Gradle build. It is intentionally not a `pnpm install` hook.

Android bindings use JNA (`net.java.dev.jna:jna:5.17.0@aar`).

## Tests

```sh
cd modules/tiro-dsp/rust && cargo test
```

The suite covers prosody measures, mel golden fixtures, filter-bank matrices,
short-buffer and invalid-input boundaries.

## Licences

`rustfft` is MIT / Apache-2.0, `realfft` is MIT, `kaldi-fbank` is Apache-2.0
and `uniffi` is MIT / Apache-2.0. No C or C++ code is compiled by this module.
