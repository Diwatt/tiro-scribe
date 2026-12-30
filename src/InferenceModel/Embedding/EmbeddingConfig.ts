import { load } from 'js-yaml';
import { z } from 'zod';
import { InferenceModelDownloaderException } from '@/Exception';
import { ErrorMessage } from '@/Exception';

/**
 * EmbeddingConfig - validated text-embedding inference parameters parsed from
 * the config.yaml shipped with the model bundle.
 */
export class EmbeddingConfig {
    public static readonly yamlSchema = z.object({
        embedding_args: z.object({
            embedding_dim: z.number().int().positive(),
            model_name: z.string().min(1).max(64),
            model_version: z.string().min(1).max(16),
            prompt_prefix: z.string().default(''),
        }),
    });

    public constructor(
        public readonly embeddingDim: number,
        public readonly modelName: string,
        public readonly modelVersion: string,
        public readonly promptPrefix: string,
    ) {}

    public static fromYamlText(text: string): EmbeddingConfig {
        let raw: unknown;
        try {
            raw = load(text);
        } catch (error) {
            throw new InferenceModelDownloaderException(
                `Embedding config.yaml is not valid YAML: ${ErrorMessage.describe(error)}`,
            );
        }

        const parsed = EmbeddingConfig.yamlSchema.safeParse(raw);
        if (!parsed.success) {
            const issues = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ');
            throw new InferenceModelDownloaderException(
                `Embedding config.yaml is missing expected model parameters: ${issues}`,
            );
        }

        return new EmbeddingConfig(
            parsed.data.embedding_args.embedding_dim,
            parsed.data.embedding_args.model_name,
            parsed.data.embedding_args.model_version,
            parsed.data.embedding_args.prompt_prefix,
        );
    }
}
