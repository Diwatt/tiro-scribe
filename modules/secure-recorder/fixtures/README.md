# TSV2 reference fixtures

Shared, deterministic encrypted-audio fixtures read identically by the iOS
(`ios/Tests/Tsv2FixtureTests.swift`) and Android
(`android/src/test/java/expo/modules/securerecorder/Tsv2FixtureTest.kt`) suites.
The key material here is test-only and never leaves these files.

Regenerate with `node modules/secure-recorder/fixtures/generate.mjs`.

## Parameters

| Name | Value |
|---|---|
| KEK (32 bytes) | `000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f` |
| DEK (32 bytes) | `303132333435363738393a3b3c3d3e3f404142434445464748494a4b4c4d4e4f` |
| File uuid (16 bytes) | `a0a1a2a3a4a5a6a7a8a9aaabacadaeaf` |
| Wrapped-key nonce | `c0c1c2c3c4c5c6c7c8c9cacb` |
| Block 0 nonce | `d0d1d2d3d4d5d6d7d8d9dadb` |
| Block 1 nonce | `e0e1e2e3e4e5e6e7e8e9eaeb` |
| Terminator nonce | `f0f1f2f3f4f5f6f7f8f9fafb` |
| Block 0 plaintext | `tsv2 fixture block 0` |
| Block 1 plaintext | `tsv2 fixture block 1` |
| Terminator plaintext | empty |

Framing sizes: header 21 bytes (`TSV2` ‖ version 2 ‖ uuid), wrapped-key frame
64 bytes (4-byte size + 12-byte nonce + 32-byte key + 16-byte tag), each data
block frame 52 bytes (4-byte size + 12-byte nonce + 20-byte ciphertext + 16-byte
tag), terminator frame 32 bytes (4-byte size + 12-byte nonce + 16-byte tag).

Reference AAD values:

- `headerAad(uuid)` = `5453563202a0a1a2a3a4a5a6a7a8a9aaabacadaeaf`
- `blockAad(uuid, 2, isLast = true)` = `a0a1a2a3a4a5a6a7a8a9aaabacadaeaf0000000201`

## Fixtures

| File | Bytes | Construction | Expected reader result |
|---|---|---|---|
| `valid.dat` | 221 | header + block 0 + block 1 + flagged terminator | chunks `tsv2 fixture block 0`, `tsv2 fixture block 1`, empty; `isLast` false / false / true; recovery `clean` |
| `reordered.dat` | 221 | block 1 then block 0, terminator kept | authentication failure on the first read |
| `truncated.dat` | 151 | valid cut inside block 1 (size header + 10 payload bytes kept) | chunk `tsv2 fixture block 0` then end; recovery `interrupted` |
| `tampered.dat` | 221 | valid with the first ciphertext byte of block 0 flipped | authentication failure on the first read |
| `missing-last-block.dat` | 189 | valid without the terminator | chunks `tsv2 fixture block 0`, `tsv2 fixture block 1`; both unflagged; recovery `interrupted` |
