/**
 * EmbeddingBundle - the compiled program and fast tokenizer an ExecuTorch text
 * embedder loads, plus the optional prompt prefix the catalogue model requires.
 * The load paths lose their file:// prefix here, the one place that knows the
 * native loader wants plain paths.
 */
export class EmbeddingBundle {
    private static readonly FILE_URI_PREFIX = 'file://';

    public readonly modelPath: string;
    public readonly tokenizerPath: string;
    public readonly defaultPrompt: string | undefined;

    public constructor(modelPath: string, tokenizerPath: string, promptPrefix: string) {
        this.modelPath = EmbeddingBundle.stripFileUri(modelPath);
        this.tokenizerPath = EmbeddingBundle.stripFileUri(tokenizerPath);
        this.defaultPrompt = promptPrefix === '' ? undefined : promptPrefix;
    }

    private static stripFileUri(path: string): string {
        return path.startsWith(EmbeddingBundle.FILE_URI_PREFIX)
            ? path.slice(EmbeddingBundle.FILE_URI_PREFIX.length)
            : path;
    }
}
