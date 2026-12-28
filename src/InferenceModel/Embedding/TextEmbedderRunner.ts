import type { TextEmbedder } from 'react-native-executorch';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { EmbeddingException, ErrorMessage, VectorLengthMismatchException } from '@/Exception';
import { TextEmbedderLoader } from './TextEmbedderLoader';
import type { EmbeddingBundle } from './Value/EmbeddingBundle';

/**
 * TextEmbedderRunner - the imperative handle on one ExecuTorch text embedder:
 * one embed call at a time (the native runner refuses concurrent calls), and
 * every vector is checked for dimension and unit norm before leaving.
 */
export class TextEmbedderRunner {
    public static readonly NORM_TOLERANCE = 0.001;

    private embedder: TextEmbedder | null = null;
    private expectedDimension = 0;
    private loadMs = 0;

    public constructor(
        private readonly loader: TextEmbedderLoader,
        private readonly logger: AppLogger,
    ) {}

    public dispose(): void {
        const embedder = this.embedder;
        this.embedder = null;
        this.expectedDimension = 0;
        embedder?.dispose();
        this.logger.debug('[TextEmbedderRunner] bundle disposed');
    }

    public async embed(text: string): Promise<Float32Array> {
        const embedder = this.requireEmbedder();
        let vector: Float32Array;
        try {
            vector = await embedder.embed(text);
        } catch (error: unknown) {
            throw new EmbeddingException(
                `The embedding failed: ${ErrorMessage.describe(error)}`,
                TextEmbedderRunner.toError(error),
            );
        }
        this.verifyVector(vector);

        return vector;
    }

    /** Embeds the texts sequentially in input order: the native runner refuses
     * overlapping calls. */
    public async embedBatch(texts: readonly string[]): Promise<Float32Array[]> {
        const vectors: Float32Array[] = [];
        for (const text of texts) {
            vectors.push(await this.embed(text));
        }

        return vectors;
    }

    public getLoadMs(): number {
        return this.loadMs;
    }

    public isLoaded(): boolean {
        return this.embedder !== null;
    }

    public async load(bundle: EmbeddingBundle, dimension: number): Promise<void> {
        if (this.embedder !== null) {
            throw new EmbeddingException('The text embedder is already loaded, dispose it first');
        }
        if (!Number.isInteger(dimension) || dimension < 1) {
            throw new EmbeddingException(`The embedding dimension (${dimension}) must be a positive integer`);
        }
        const startedAtMs = Date.now();
        try {
            this.embedder = await this.loader.load(bundle);
            this.expectedDimension = dimension;
        } catch (error: unknown) {
            throw new EmbeddingException(
                `The embedding bundle failed to load: ${ErrorMessage.describe(error)}`,
                TextEmbedderRunner.toError(error),
            );
        }
        this.loadMs = Date.now() - startedAtMs;
        this.logger.debug('[TextEmbedderRunner] bundle loaded', { loadMs: this.loadMs, dimension });
    }

    private requireEmbedder(): TextEmbedder {
        if (this.embedder === null) {
            throw new EmbeddingException('The text embedder is not loaded');
        }

        return this.embedder;
    }

    private verifyVector(vector: Float32Array): void {
        if (vector.length !== this.expectedDimension) {
            throw new VectorLengthMismatchException(
                `Expected ${this.expectedDimension} embedding dimensions, got ${vector.length}`,
            );
        }
        let squaredSum = 0;
        for (const value of vector) {
            squaredSum += value * value;
        }
        const norm = Math.sqrt(squaredSum);
        if (!Number.isFinite(norm) || Math.abs(norm - 1) > TextEmbedderRunner.NORM_TOLERANCE) {
            throw new EmbeddingException(`The embedding vector is not unit length (norm ${norm})`);
        }
    }

    private static toError(error: unknown): Error {
        return error instanceof Error ? error : new Error(String(error));
    }
}

Container.register(
    TextEmbedderRunner,
    () => new TextEmbedderRunner(Container.get(TextEmbedderLoader), Container.get(AppLogger)),
);
