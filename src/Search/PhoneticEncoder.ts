import { doubleMetaphone } from 'double-metaphone';

/**
 * PhoneticEncoder - the Double Metaphone primary code of one token after a
 * light normalization (diacritics stripped, lowercase, alphanumeric only).
 * Only the primary code is stored, bounded to the column length; the
 * alternate code is ignored.
 */
export class PhoneticEncoder {
    public static readonly MAX_PHONETIC_CODE_LENGTH = 16;

    private static readonly DIACRITICS_PATTERN = /\p{Mn}/gu;
    private static readonly NON_ALPHANUMERIC_PATTERN = /[^\p{L}\p{N}]+/gu;

    public static encode(token: string): string {
        const normalized = token
            .normalize('NFD')
            .replace(PhoneticEncoder.DIACRITICS_PATTERN, '')
            .toLowerCase()
            .replace(PhoneticEncoder.NON_ALPHANUMERIC_PATTERN, '');
        if (normalized.length === 0) {
            return '';
        }

        return doubleMetaphone(normalized)[0].slice(0, PhoneticEncoder.MAX_PHONETIC_CODE_LENGTH);
    }
}
