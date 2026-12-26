import { z } from 'zod';
import { AsrException } from '@/Exception';

/**
 * ParakeetTokenizer - the SentencePiece/BPE pieces a Parakeet bundle carries in
 * tokenizer.json: token id to piece for the text stream, plus the special ids
 * the transcript skips. Word and turn boundaries belong to TiroDsp.buildAsrTurns:
 * this class only answers which piece a token id spells.
 */
export class ParakeetTokenizer {
    private static readonly SCHEMA = z.object({
        model: z.object({
            vocab: z.record(z.string(), z.number().int().nonnegative()),
        }),
        added_tokens: z
            .array(
                z.object({
                    id: z.number().int().nonnegative(),
                    content: z.string(),
                    special: z.boolean().optional(),
                }),
            )
            .default([]),
    });

    public constructor(
        private readonly pieceById: Readonly<Record<number, string>>,
        private readonly specialIds: ReadonlySet<number>,
    ) {}

    public static fromAssets(tokenizer: unknown): ParakeetTokenizer {
        const parsed = ParakeetTokenizer.SCHEMA.safeParse(tokenizer);
        if (!parsed.success) {
            throw new AsrException(`Parakeet tokenizer.json is invalid: ${parsed.error.message}`);
        }
        const pieceById: Record<number, string> = {};
        for (const [piece, tokenId] of Object.entries(parsed.data.model.vocab)) {
            pieceById[tokenId] = piece;
        }
        const specialIds = new Set<number>();
        for (const addedToken of parsed.data.added_tokens) {
            pieceById[addedToken.id] = addedToken.content;
            if (addedToken.special === true) {
                specialIds.add(addedToken.id);
            }
        }

        return new ParakeetTokenizer(pieceById, specialIds);
    }

    public getPieceOf(tokenId: number): string {
        const piece = this.pieceById[tokenId];
        if (piece === undefined) {
            throw new AsrException(`Parakeet vocabulary has no token for id ${tokenId}`);
        }

        return piece;
    }

    public isSpecialToken(tokenId: number): boolean {
        return this.specialIds.has(tokenId);
    }
}
