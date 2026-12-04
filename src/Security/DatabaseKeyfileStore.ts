/**
 * DatabaseKeyfileStore – The on-disk vault keyfile: format (Zod schema, version)
 * and file I/O. Pure persistence: the encryption of the database key under the
 * unlock secrets lives in DatabaseKeyCipher (cf. docs/AUTH_GATED_BOOT.md).
 */

import { File, Paths } from 'expo-file-system';
import { z } from 'zod';
import { Container } from '@/Core/Container';
import { FileEraser } from '@/Core/FileEraser';
import { InvalidKeyfileException } from '@/Exception';
import { EncryptedDatabaseKey } from './EncryptedDatabaseKey';

export class DatabaseKeyfileStore {
    public static readonly VERSION = 1;
    public static readonly FILE_NAME = 'keyfile.json';

    public static readonly slotSchema = z
        .object({
            salt: z.string().min(1),
            encrypted: z.string().min(1),
        })
        .transform((shape) => new EncryptedDatabaseKey(shape.salt, shape.encrypted));

    public static readonly schema = z.object({
        version: z.literal(DatabaseKeyfileStore.VERSION),
        slots: z.object({
            password: DatabaseKeyfileStore.slotSchema,
            recovery: DatabaseKeyfileStore.slotSchema,
            biometry: z
                .object({
                    alias: z.string().min(1),
                    encrypted: z.string().min(1),
                })
                .optional(),
        }),
    });

    public async exists(): Promise<boolean> {
        return DatabaseKeyfileStore.getFile().exists;
    }

    /** Parses and validates keyfile JSON from disk; throws on invalid JSON, shape or version. */
    public parse(rawJson: string): DatabaseKeyfileContent {
        let parsedJson: unknown;
        try {
            parsedJson = JSON.parse(rawJson) as unknown;
        } catch (error: unknown) {
            throw new InvalidKeyfileException(
                'The keyfile is not valid JSON.',
                error instanceof Error ? error : undefined,
            );
        }

        const result = DatabaseKeyfileStore.schema.safeParse(parsedJson);
        if (!result.success) {
            throw new InvalidKeyfileException(
                'The keyfile content is invalid or carries an unsupported version.',
                result.error,
            );
        }

        return result.data;
    }

    public async read(): Promise<DatabaseKeyfileContent> {
        const raw = await DatabaseKeyfileStore.getFile().text();

        return this.parse(raw);
    }

    /** Atomic persistence: the content lands through a rename with explicit
     * overwrite, so a kill mid-write can never leave a half-written JSON at the
     * keyfile path (cf. docs/AUTH_GATED_BOOT.md — a torn keyfile would brick
     * the next boot). */
    public async write(content: DatabaseKeyfileContent): Promise<void> {
        const target = DatabaseKeyfileStore.getFile();
        // the new file-system API does not create parents on write: the SQLite
        // folder normally exists (expo-sqlite made it with the database), but the
        // keyfile must not depend on that ordering
        target.parentDirectory.create({ intermediates: true, idempotent: true });
        const temporary = new File(`${target.uri}.tmp`);
        await temporary.write(JSON.stringify(content));
        await temporary.move(target, { overwrite: true });
    }

    /** Removes the keyfile and any leftover temp file (recovery path only). */
    public async delete(): Promise<void> {
        const keyfileUri = DatabaseKeyfileStore.getFile().uri;
        FileEraser.eraseIfPresent(keyfileUri);
        FileEraser.eraseIfPresent(`${keyfileUri}.tmp`);
    }

    private static getFile(): File {
        return new File(Paths.document, 'SQLite', DatabaseKeyfileStore.FILE_NAME);
    }
}

export type DatabaseKeyfileContent = z.infer<typeof DatabaseKeyfileStore.schema>;

Container.register(DatabaseKeyfileStore, () => new DatabaseKeyfileStore());
