import { File } from 'expo-file-system';
import { E2eScenarioException } from '../Exception/E2eScenarioException';

/** Renames the encoder .pte away so the model loader reports it unavailable, then renames it back. */
export class EncoderFileHider {
    private static readonly HIDDEN_SUFFIX = '.hidden-by-e2e';

    public constructor(private readonly encoderPath: string) {}

    /** @throws {E2eScenarioException} When the encoder file is missing. */
    public async hide(): Promise<void> {
        const encoder = this.getEncoderFile();
        if (!encoder.exists) {
            throw new E2eScenarioException(`Encoder file is missing: ${this.encoderPath}`, 'ENCODER_FILE_MISSING');
        }
        await encoder.move(this.getHiddenFile());
    }

    /** No-op when the file is not hidden. */
    public async restore(): Promise<void> {
        const hidden = this.getHiddenFile();
        if (hidden.exists) {
            await hidden.move(this.getEncoderFile());
        }
    }

    public async isHidden(): Promise<boolean> {
        return !this.getEncoderFile().exists && this.getHiddenFile().exists;
    }

    /** Hides the encoder for the duration of `action` and always restores it. */
    public async runWhileHidden<TResult>(action: () => Promise<TResult>): Promise<TResult> {
        await this.hide();
        try {
            return await action();
        } finally {
            await this.restore();
        }
    }

    private getEncoderFile(): File {
        return new File(`file://${this.encoderPath}`);
    }

    private getHiddenFile(): File {
        return new File(`file://${this.encoderPath}${EncoderFileHider.HIDDEN_SUFFIX}`);
    }
}
