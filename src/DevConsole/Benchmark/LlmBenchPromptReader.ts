import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { ErrorMessage } from '@/Exception';
import { CollationDeltaFormatter, EncounterCollator } from '@/Pipeline';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { LlmBenchPrompt, LlmBenchPromptKind } from '../Value/LlmBenchPrompt';

/**
 * The prompts one LLM bench runs: one short order, the collation delta of the last encounter when
 * it has one, and one long synthetic dialogue. The synthetic text carries no session content; the
 * real delta is its own prompt.
 */
export class LlmBenchPromptReader {
    /** 1 token is about 3.5 characters of French: nine thousand characters land
     * the long prompt in the 2 000-2 500 token window of the plan. */
    private static readonly LONG_PROMPT_TARGET_CHARS = 9_000;

    private static readonly LONG_PROMPT_DIALOGUE_BLOCK =
        "Thérapeute : Comment s'est passée la semaine depuis notre dernière séance ?\n" +
        "Patient : Plutôt bien, même si j'ai eu du mal à dormir les deux premières nuits.\n" +
        'Thérapeute : Vous avez une idée de ce qui a perturbé votre sommeil ?\n' +
        'Patient : Je repensais beaucoup au travail, aux délais qui s’accumulent.\n' +
        'Thérapeute : Et quand vous repensez à ces délais, que se passe-t-il dans votre corps ?\n' +
        "Patient : Une tension dans la poitrine, comme si je n'arrivais pas à respirer complètement.\n" +
        'Thérapeute : Nous avons déjà travaillé cette sensation, vous souvenez-vous de ce qui l’apaise ?\n' +
        "Patient : La respiration en trois temps, celle qu'on avait essayée au début.\n\n";

    private static readonly LONG_PROMPT_HEADER =
        "Tu arbitres la transcription d'une séance entre un thérapeute et son patient. " +
        "Les échanges ci-dessous sont la fenêtre de dialogue retenue pour la séance, dans l'ordre chronologique.\n\n";

    private static readonly SHORT_PROMPT_TEXT = 'Réponds OK.';

    public constructor(
        private readonly encounterRepository: EncounterRepository,
        private readonly encounterCollator: EncounterCollator,
        private readonly logger: AppLogger,
    ) {}

    /** The prompts in run order: the short order, the encounter delta when there is
     * one, then the long synthetic dialogue. */
    public async read(): Promise<readonly LlmBenchPrompt[]> {
        const prompts = [new LlmBenchPrompt(LlmBenchPromptKind.Short, LlmBenchPromptReader.SHORT_PROMPT_TEXT)];
        const deltaText = await this.readDeltaText();
        if (deltaText !== null) {
            prompts.push(new LlmBenchPrompt(LlmBenchPromptKind.Delta, deltaText));
        }
        prompts.push(new LlmBenchPrompt(LlmBenchPromptKind.Long, LlmBenchPromptReader.getLongPromptText()));

        return prompts;
    }

    /** The last encounter's collation delta, or null while there is no attributed
     * transcript or no divergent turn to arbitrate. */
    private async readDeltaText(): Promise<string | null> {
        try {
            const encounter = await this.encounterRepository.findLatest();
            if (encounter === null) {
                return null;
            }
            const collated = await this.encounterCollator.collate(encounter);

            return collated === null ? null : CollationDeltaFormatter.getText(collated);
        } catch (error: unknown) {
            this.logger.warn('[LlmBenchPromptReader] no collation delta for the bench', {
                message: ErrorMessage.describe(error),
            });

            return null;
        }
    }

    private static getLongPromptText(): string {
        const blocks: string[] = [];
        let length = LlmBenchPromptReader.LONG_PROMPT_HEADER.length;
        while (length < LlmBenchPromptReader.LONG_PROMPT_TARGET_CHARS) {
            blocks.push(LlmBenchPromptReader.LONG_PROMPT_DIALOGUE_BLOCK);
            length += LlmBenchPromptReader.LONG_PROMPT_DIALOGUE_BLOCK.length;
        }

        return `${LlmBenchPromptReader.LONG_PROMPT_HEADER}${blocks.join('')}`;
    }
}

Container.register(
    LlmBenchPromptReader,
    () =>
        new LlmBenchPromptReader(
            Container.get(EncounterRepository),
            Container.get(EncounterCollator),
            Container.get(AppLogger),
        ),
);
