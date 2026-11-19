export class AsrVocabulary {
    public constructor(public readonly pieces: readonly string[]) {}

    public decode(tokenIds: readonly number[]): string {
        let text = '';
        for (const tokenId of tokenIds) {
            if (tokenId < 0 || tokenId >= this.pieces.length) {
                throw new Error(`Vocabulary id ${tokenId} is out of range (0..${this.pieces.length - 1})`);
            }
            if (AsrVocabulary.isControlPiece(this.pieces[tokenId])) {
                continue;
            }
            text += this.pieces[tokenId].replaceAll('▁', ' ');
        }

        return text.trim();
    }

    /** The `<|predict_lang|>` id: multilingual decode start; null when the tokenizer has none. */
    public predictLanguageTokenId(): number | null {
        return this.controlTokenId('predict_lang');
    }

    /** The id of a language token from its tag ('fr' -> `<|fr|>`); null when unknown. */
    public languageTokenId(tag: string): number | null {
        const index = this.pieces.indexOf(`<|${tag}|>`);

        return index === -1 || !AsrVocabulary.isLanguagePiece(this.pieces[index]) ? null : index;
    }

    /** The language tag of an emitted token (`<|fr|>` -> 'fr'); null for non-language tokens. */
    public getLanguageTagOf(tokenId: number): string | null {
        const piece = this.pieces[tokenId];
        if (piece === undefined || !AsrVocabulary.isLanguagePiece(piece)) {
            return null;
        }

        return piece.slice(2, -2);
    }

    private controlTokenId(name: string): number | null {
        const index = this.pieces.indexOf(`<|${name}|>`);

        return index === -1 ? null : index;
    }

    /** Control pieces (`<unk>`, `<pad>`, `<|...|>` toggles and language tags) carry no text. */
    private static isControlPiece(piece: string): boolean {
        return piece.startsWith('<') && piece.endsWith('>');
    }

    /** Language pieces are `<|xx|>`-shaped: a short lowercase tag, no separators. */
    private static isLanguagePiece(piece: string): boolean {
        if (!piece.startsWith('<|') || !piece.endsWith('|>')) {
            return false;
        }
        const tag = piece.slice(2, -2);
        if (tag.length < 2 || tag.length > 3) {
            return false;
        }

        return tag === tag.toLowerCase() && !tag.includes(':') && !tag.includes('_');
    }
}
