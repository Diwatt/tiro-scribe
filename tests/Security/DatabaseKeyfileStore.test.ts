import { File, Paths } from 'expo-file-system';
import { InvalidKeyfileException } from '@/Exception';

// The gate's global mock replaces the whole module: restore the real one so the
// class-based API runs against jest-expo's in-memory filesystem.
jest.mock('expo-file-system', () => jest.requireActual('expo-file-system'));
import { Cryptography } from '@/Security/Cryptography';
import { DatabaseKeyCipher } from '@/Security/DatabaseKeyCipher';
import { DatabaseKeyfileStore } from '@/Security/DatabaseKeyfileStore';
import { RecoveryCode } from '@/Security/RecoveryCode';

describe('DatabaseKeyfileStore', () => {
    const keyfile = new DatabaseKeyfileStore();
    const keyEncryption = new DatabaseKeyCipher(new Cryptography(), new RecoveryCode());

    const dbKey = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b8550';
    const password = 'correct-horse-42';
    const recoveryCode = 'ABCD-EFGH-JKLM';
    const therapistUuid = 'thera-1';

    const createContent = () =>
        keyEncryption.create({
            dbKey,
            password,
            recoveryCode,
            therapistUuid,
        });

    describe('parse', () => {
        it('throws InvalidKeyfileException on invalid JSON', () => {
            expect(() => keyfile.parse('not-json{')).toThrow(InvalidKeyfileException);
        });

        it('throws InvalidKeyfileException on an unsupported version', () => {
            const content = createContent();
            const tampered = JSON.stringify({ ...content, version: 99 });

            expect(() => keyfile.parse(tampered)).toThrow(InvalidKeyfileException);
        });

        it('throws InvalidKeyfileException when a slot is missing', () => {
            const content = JSON.parse(JSON.stringify(createContent()));
            delete content.slots.recovery;

            expect(() => keyfile.parse(JSON.stringify(content))).toThrow(InvalidKeyfileException);
        });
    });

    describe('disk I/O (in-memory filesystem)', () => {
        const keyfilePath = () => new File(Paths.document, 'SQLite', DatabaseKeyfileStore.FILE_NAME);

        beforeEach(async () => {
            await keyfile.delete();
        });

        it('writes atomically: the temp file is renamed onto the keyfile path', async () => {
            const content = createContent();

            await keyfile.write(content);

            expect(keyfilePath().exists).toBe(true);
            expect(new File(`${keyfilePath().uri}.tmp`).exists).toBe(false);
            expect(keyfile.parse(await keyfilePath().text())).toEqual(content);
        });

        it('overwrites the previous keyfile on a second write', async () => {
            await keyfile.write(createContent());
            const rotated = keyEncryption.changePassword(createContent(), dbKey, 'another-password');

            await keyfile.write(rotated);

            const stored = keyfile.parse(await keyfilePath().text());
            expect(keyEncryption.decryptWithPassword(stored, 'another-password')).toBe(dbKey);
            expect(keyEncryption.decryptWithPassword(stored, password)).toBeNull();
        });

        it('reads back and decrypts the stored keyfile', async () => {
            const content = createContent();
            await keyfile.write(content);

            const read = await keyfile.read();

            expect(keyEncryption.decryptWithPassword(read, password)).toBe(dbKey);
            expect(keyEncryption.decryptWithRecoveryCode(read, recoveryCode)).toBe(dbKey);
        });

        it('reports existence from the filesystem', async () => {
            expect(await keyfile.exists()).toBe(false);

            await keyfile.write(createContent());

            expect(await keyfile.exists()).toBe(true);
        });

        it('removes the keyfile and its temp leftover on delete, idempotently', async () => {
            await keyfile.write(createContent());
            const temp = new File(`${keyfilePath().uri}.tmp`);
            await temp.write('leftover');

            await keyfile.delete();
            await keyfile.delete();

            expect(keyfilePath().exists).toBe(false);
            expect(temp.exists).toBe(false);
        });
    });
});
