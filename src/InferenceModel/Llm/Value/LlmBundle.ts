/**
 * LlmBundle - the three files an ExecuTorch LLM runner needs: the compiled
 * program, its fast tokenizer (tokenizer.json) and the chat template config
 * (tokenizer_config.json). The load paths lose their file:// prefix here, the
 * one place that knows the native loader wants plain paths.
 */
export class LlmBundle {
    private static readonly FILE_URI_PREFIX = 'file://';

    public readonly modelPath: string;
    public readonly tokenizerConfigPath: string;
    public readonly tokenizerPath: string;

    public constructor(modelPath: string, tokenizerPath: string, tokenizerConfigPath: string) {
        this.modelPath = LlmBundle.stripFileUri(modelPath);
        this.tokenizerPath = LlmBundle.stripFileUri(tokenizerPath);
        this.tokenizerConfigPath = LlmBundle.stripFileUri(tokenizerConfigPath);
    }

    private static stripFileUri(path: string): string {
        return path.startsWith(LlmBundle.FILE_URI_PREFIX) ? path.slice(LlmBundle.FILE_URI_PREFIX.length) : path;
    }
}
