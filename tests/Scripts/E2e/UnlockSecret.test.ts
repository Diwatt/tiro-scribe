import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { UnlockSecret } from '../../../scripts/E2e/UnlockSecret';

describe(UnlockSecret, () => {
    let directory: string;

    beforeEach(() => {
        directory = fs.mkdtempSync(path.join(os.tmpdir(), 'tiro-unlock-secret-'));
    });

    afterEach(() => {
        fs.rmSync(directory, { recursive: true, force: true });
    });

    const writeSecrets = (content: string): string => {
        const secretsFilePath = path.join(directory, 'secrets.env');
        fs.writeFileSync(secretsFilePath, content);

        return secretsFilePath;
    };

    it('reads the unlock secret of a quoted value, past the comments and the other keys', () => {
        const secretsFilePath = writeSecrets('# Example: ARGENT_SECRET_DEV_UNLOCK\nHF_TOKEN=hf-token\nARGENT_SECRET_DEV_UNLOCK="master pass"\n');

        expect(UnlockSecret.read(secretsFilePath)).toBe('master pass');
    });

    it('reads an unquoted value', () => {
        expect(UnlockSecret.read(writeSecrets('ARGENT_SECRET_DEV_UNLOCK=master-pass\n'))).toBe('master-pass');
    });

    it('reads a file with Windows line endings', () => {
        expect(UnlockSecret.read(writeSecrets('ARGENT_SECRET_DEV_UNLOCK="master pass"\r\n'))).toBe('master pass');
    });

    it('throws when the secrets file is missing', () => {
        expect(() => UnlockSecret.read(path.join(directory, 'absent.env'))).toThrow(
            `Secrets file not found: ${path.join(directory, 'absent.env')}`,
        );
    });

    it('throws when the unlock key is missing from the secrets file', () => {
        const secretsFilePath = writeSecrets('HF_TOKEN=hf-token\n');

        expect(() => UnlockSecret.read(secretsFilePath)).toThrow(`ARGENT_SECRET_DEV_UNLOCK is missing from ${secretsFilePath}`);
    });

    it('throws when the unlock secret is empty', () => {
        const secretsFilePath = writeSecrets('ARGENT_SECRET_DEV_UNLOCK=\n');

        expect(() => UnlockSecret.read(secretsFilePath)).toThrow(`ARGENT_SECRET_DEV_UNLOCK is missing from ${secretsFilePath}`);
    });
});
