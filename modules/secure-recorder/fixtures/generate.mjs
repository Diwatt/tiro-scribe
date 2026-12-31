// Deterministic TSV2 reference fixtures shared by the iOS and Android test suites.
// Run: node modules/secure-recorder/fixtures/generate.mjs
import { createCipheriv } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUTPUT_DIRECTORY = dirname(fileURLToPath(import.meta.url));

const KEK = Buffer.from('000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f', 'hex');
const UUID = Buffer.from('a0a1a2a3a4a5a6a7a8a9aaabacadaeaf', 'hex');
const DEK = Buffer.from('303132333435363738393a3b3c3d3e3f404142434445464748494a4b4c4d4e4f', 'hex');
const WRAPPED_NONCE = Buffer.from('c0c1c2c3c4c5c6c7c8c9cacb', 'hex');
const BLOCK_NONCES = [
    Buffer.from('d0d1d2d3d4d5d6d7d8d9dadb', 'hex'),
    Buffer.from('e0e1e2e3e4e5e6e7e8e9eaeb', 'hex'),
    Buffer.from('f0f1f2f3f4f5f6f7f8f9fafb', 'hex'),
];
const PLAINTEXTS = [
    Buffer.from('tsv2 fixture block 0', 'ascii'),
    Buffer.from('tsv2 fixture block 1', 'ascii'),
    Buffer.alloc(0),
];

function headerAad(uuid) {
    return Buffer.concat([Buffer.from('TSV2', 'ascii'), Buffer.from([2]), uuid]);
}

function blockAad(uuid, index, isLast) {
    const indexBytes = Buffer.alloc(4);
    indexBytes.writeUInt32BE(index);
    return Buffer.concat([uuid, indexBytes, Buffer.from([isLast ? 1 : 0])]);
}

function seal(key, nonce, plaintext, aad) {
    const cipher = createCipheriv('aes-256-gcm', key, nonce);
    cipher.setAAD(aad);
    const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    return Buffer.concat([nonce, ciphertext, cipher.getAuthTag()]);
}

function frame(payload) {
    const size = Buffer.alloc(4);
    size.writeUInt32BE(payload.length);
    return Buffer.concat([size, payload]);
}

const Header = Buffer.concat([Buffer.from('TSV2', 'ascii'), Buffer.from([2]), UUID]);
const Wrapped = frame(seal(KEK, WRAPPED_NONCE, DEK, headerAad(UUID)));
const Blocks = PLAINTEXTS.map((plaintext, index) =>
    frame(seal(DEK, BLOCK_NONCES[index], plaintext, blockAad(UUID, index, index === PLAINTEXTS.length - 1))),
);
const Valid = Buffer.concat([Header, Wrapped, ...Blocks]);

const Tampered = Buffer.from(Valid);
Tampered[Header.length + Wrapped.length + 4 + 12] ^= 0x01;

const Reordered = Buffer.concat([Header, Wrapped, Blocks[1], Blocks[0], Blocks[2]]);
const MissingLastBlock = Valid.subarray(0, Valid.length - Blocks[2].length);
const Truncated = Valid.subarray(0, Header.length + Wrapped.length + Blocks[0].length + 4 + 10);

const Files = {
    'valid.dat': Valid,
    'reordered.dat': Reordered,
    'truncated.dat': Truncated,
    'tampered.dat': Tampered,
    'missing-last-block.dat': MissingLastBlock,
};

for (const [Name, Bytes] of Object.entries(Files)) {
    writeFileSync(join(OUTPUT_DIRECTORY, Name), Bytes);
}
