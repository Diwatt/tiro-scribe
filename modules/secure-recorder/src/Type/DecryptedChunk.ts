/**
 * One decrypted block handed to a pull-based consumer.
 *
 * isLast marks the final block carrying data; once it has been read the
 * native reader is exhausted and readNextChunk() returns an empty block.
 * recovery reports how the stream ended: "clean" when the flagged terminator
 * was consumed, "interrupted" when the session crashed before close.
 */
export interface DecryptedChunk {
    data: Uint8Array;
    isLast: boolean;
    recovery?: 'clean' | 'interrupted';
}
