import { z } from 'zod';
import { AsrException } from '@/Exception';

/**
 * WhisperTokenDecoder - byte-level BPE decoder of an exported Whisper model,
 * read from its own files (vocab.json + added_tokens.json) instead of a
 * borrowed vocabulary: Whisper encodes text as raw UTF-8 bytes (GPT-2 byte
 * alphabet), so accented French survives where a SentencePiece vocabulary
 * mangles it. Added tokens (specials, language tags, timestamps) decode to
 * nothing — the decode loop consumes them itself. Encoding stays unused: the
 * transcribe prompt is pure special-token ids.
 */
export class WhisperTokenDecoder {
    private static readonly VOCAB_SCHEMA = z.record(z.string(), z.number());
    private static readonly ADDED_TOKENS_SCHEMA = z.record(z.string(), z.number());
    private static readonly REPLACEMENT_CHARACTER = '\uFFFD';

    public constructor(
        private readonly tokenById: Readonly<Record<number, string>>,
        private readonly addedContentById: Readonly<Record<number, string>>,
        private readonly byteByCharacter: Readonly<Record<string, number>>,
    ) {}

    public static fromAssets(vocab: unknown, addedTokens: unknown): WhisperTokenDecoder {
        const parsedVocab = WhisperTokenDecoder.VOCAB_SCHEMA.parse(vocab);
        const parsedAdded = WhisperTokenDecoder.ADDED_TOKENS_SCHEMA.parse(addedTokens);
        const tokenById: Record<number, string> = {};
        for (const [token, id] of Object.entries(parsedVocab)) {
            tokenById[id] = token;
        }
        const addedContentById: Record<number, string> = {};
        for (const [content, id] of Object.entries(parsedAdded)) {
            addedContentById[id] = content;
        }

        return new WhisperTokenDecoder(tokenById, addedContentById, WhisperTokenDecoder.buildByteByCharacter());
    }

    public decode(tokenIds: readonly number[]): string {
        const characters: string[] = [];
        for (const tokenId of tokenIds) {
            if (this.addedContentById[tokenId] !== undefined) {
                continue;
            }
            const token = this.tokenById[tokenId];
            if (token === undefined) {
                throw new AsrException(`Whisper vocabulary has no token for id ${tokenId}`);
            }
            characters.push(token);
        }

        return this.decodeUtf8(characters.join(''));
    }

    /** GPT-2 byte alphabet: every 256 byte values mapped to printable unicode
     * characters, so a BPE token string maps back to raw bytes. */
    private static buildByteByCharacter(): Readonly<Record<string, number>> {
        const byteValues: number[] = [];
        for (let byte = 33; byte <= 126; byte++) {
            byteValues.push(byte);
        }
        for (let byte = 161; byte <= 172; byte++) {
            byteValues.push(byte);
        }
        for (let byte = 174; byte <= 255; byte++) {
            byteValues.push(byte);
        }
        const characterByByte: Record<number, string> = {};
        for (const byte of byteValues) {
            characterByByte[byte] = String.fromCharCode(byte);
        }
        let offset = 0;
        for (let byte = 0; byte < 256; byte++) {
            if (characterByByte[byte] === undefined) {
                characterByByte[byte] = String.fromCharCode(256 + offset);
                offset += 1;
            }
        }

        const byteByCharacter: Record<string, number> = {};
        for (const [byte, character] of Object.entries(characterByByte)) {
            byteByCharacter[character] = Number(byte);
        }

        return byteByCharacter;
    }

    /** Manual UTF-8 decode (no TextDecoder on Hermes): multi-byte sequences are
     * reassembled, invalid bytes become the replacement character. */
    private decodeUtf8(text: string): string {
        const bytes: number[] = [];
        for (const character of text) {
            const byte = this.byteByCharacter[character];
            if (byte === undefined) {
                throw new AsrException(`Whisper token text carries a character outside the byte alphabet: '${character}'`);
            }
            bytes.push(byte);
        }

        let decoded = '';
        let index = 0;
        while (index < bytes.length) {
            const first = bytes[index];
            const nbBytes = WhisperTokenDecoder.getNbBytesOfSequence(first);
            if (nbBytes === 0 || index + nbBytes > bytes.length) {
                decoded += WhisperTokenDecoder.REPLACEMENT_CHARACTER;
                index += 1;
                continue;
            }
            const codePoint = WhisperTokenDecoder.codePoint(bytes, index, nbBytes);
            if (codePoint === null) {
                decoded += WhisperTokenDecoder.REPLACEMENT_CHARACTER;
                index += 1;
                continue;
            }
            decoded += String.fromCodePoint(codePoint);
            index += nbBytes;
        }

        return decoded;
    }

    private static getNbBytesOfSequence(first: number): number {
        if (first < 0x80) {
            return 1;
        }
        if (first >= 0xc2 && first <= 0xdf) {
            return 2;
        }
        if (first >= 0xe0 && first <= 0xef) {
            return 3;
        }
        if (first >= 0xf0 && first <= 0xf4) {
            return 4;
        }

        return 0;
    }

    private static codePoint(bytes: readonly number[], index: number, nbBytes: number): number | null {
        let codePoint = nbBytes === 1 ? bytes[index] : bytes[index] & (0x7f >> nbBytes);
        for (let offset = 1; offset < nbBytes; offset++) {
            const continuation = bytes[index + offset];
            if ((continuation & 0xc0) !== 0x80) {
                return null;
            }
            codePoint = (codePoint << 6) | (continuation & 0x3f);
        }

        return codePoint;
    }
}
