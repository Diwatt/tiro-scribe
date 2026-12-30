import * as ExpoCrypto from 'expo-crypto';
import QuickCrypto from 'react-native-quick-crypto';
import { Container } from '@/Core/Container';

/**
 * RecoveryCode – Vault recovery code format and key derivation.
 * Human-readable canonical form XXXX-XXXX-XXXX. Uses expo-crypto for entropy.
 */
export class RecoveryCode {
    public static readonly ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    public static readonly CODE_LENGTH = 12;
    public static readonly GROUP_LENGTH = 4;
    public static readonly NB_GROUPS = RecoveryCode.CODE_LENGTH / RecoveryCode.GROUP_LENGTH;

    private static readonly KEY_BYTES = 32;
    private static readonly PBKDF2_ITERATIONS = 100_000;

    /** True when the text carries exactly CODE_LENGTH alphabet characters (case and separators ignored). */
    public static isValidCode(text: string): boolean {
        return RecoveryCode.clean(text).length === RecoveryCode.CODE_LENGTH;
    }

    /** The fixed display boxes of a kit code: always NB_GROUPS blocks, the missing ones empty. */
    public static getDisplayGroups(text: string): readonly string[] {
        const groups = RecoveryCode.getGroups(text);
        const display: string[] = [];
        for (let index = 0; index < RecoveryCode.NB_GROUPS; index += 1) {
            display.push(groups[index] ?? '');
        }

        return display;
    }

    /** The display blocks of a kit code, in its canonical grouping. */
    public static getGroups(text: string): readonly string[] {
        const canonical = RecoveryCode.canonicalize(text);
        if (canonical.length === 0) {
            return [];
        }

        return canonical.split('-');
    }

    /** Canonical kit form XXXX-XXXX-XXXX from loose user input. */
    public static canonicalize(text: string): string {
        const cleaned = RecoveryCode.clean(text);
        const groups: string[] = [];
        for (let index = 0; index < cleaned.length; index += RecoveryCode.GROUP_LENGTH) {
            groups.push(cleaned.slice(index, index + RecoveryCode.GROUP_LENGTH));
        }

        return groups.join('-');
    }

    /**
     * Generates a recovery code in one pass using expo-crypto.
     * Uniform character selection (alphabet length is a power of two, no modulo bias).
     */
    public create(): string {
        const bytes = new Uint8Array(RecoveryCode.CODE_LENGTH);
        ExpoCrypto.getRandomValues(bytes);

        const parts: string[] = [];
        for (let index = 0; index < RecoveryCode.CODE_LENGTH; index += RecoveryCode.GROUP_LENGTH) {
            let part = '';
            for (let offset = 0; offset < RecoveryCode.GROUP_LENGTH; offset++) {
                const byte = bytes[index + offset];
                part += RecoveryCode.ALPHABET.charAt(byte % RecoveryCode.ALPHABET.length);
            }
            parts.push(part);
        }

        return parts.join('-');
    }

    /**
     * Derives a key from the recovery code using PBKDF2 with a unique salt (therapist UUID).
     */
    public keyFromCode(code: string, salt: string): string {
        const derived = QuickCrypto.pbkdf2Sync(
            code,
            salt,
            RecoveryCode.PBKDF2_ITERATIONS,
            RecoveryCode.KEY_BYTES,
            'SHA-256',
        );
        return derived.toString('hex');
    }

    private static clean(text: string): string {
        return [...text.toUpperCase()].filter((character) => RecoveryCode.ALPHABET.includes(character)).join('');
    }
}

Container.register(RecoveryCode, () => new RecoveryCode());
