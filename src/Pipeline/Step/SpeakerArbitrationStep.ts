import type { llm } from 'react-native-executorch';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { CursorUnit } from '@/Entity/CursorUnit';
import type { Encounter } from '@/Entity/Encounter';
import { SpeechTurn } from '@/Entity/SpeechTurn';
import { StepKey } from '@/Entity/StepKey';
import type { Transcription } from '@/Entity/Transcription';
import { PipelineException } from '@/Exception';
import { LlmModel } from '@/InferenceModel/Llm/LlmModel';
import { LlmRunner } from '@/InferenceModel/Llm/LlmRunner';
import { ModelConfigResolver } from '@/InferenceModel/Installation/ModelConfigResolver';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { EncounterCollator } from '../Collation/EncounterCollator';
import { SpeakerArbitrationConsensus } from '../LlmArbitration/SpeakerArbitrationConsensus';
import { LlmArbitrationRequestBuilder } from '../LlmArbitration/LlmArbitrationRequestBuilder';
import { SpeakerArbitrationPrompt } from '../LlmArbitration/SpeakerArbitrationPrompt';
import type { LlmArbitrationRequest } from '../LlmArbitration/Value/LlmArbitrationRequest';
import type { SpeakerArbitrationDecision } from '../LlmArbitration/Value/SpeakerArbitrationDecision';
import { SpeakerArbitrationAnswers } from '../LlmArbitration/Value/SpeakerArbitrationAnswers';
import { SpeakerArbitrationReply } from '../LlmArbitration/Value/SpeakerArbitrationReply';
import type { ReservedModels } from '../ModelLoading/Value/ReservedModels';
import type { ComputeTarget } from '../Throttle/Value/ComputeTarget';
import { StepRequirements } from '../Throttle/Value/StepRequirements';
import type { Step } from './Step';

/**
 * SpeakerArbitrationStep - the J4 semantic pass: it reads the diarized turns,
 * asks the on-device LLM to relabel the turns the dialogue or the acoustics
 * doubt, and applies only what the cross-group consensus accepts. The text is
 * never touched and the diarized label stays aside, so a clear restores it.
 * Without an installed LLM the throttle waits - the transcript itself is
 * already persisted by the upstream steps.
 */
export class SpeakerArbitrationStep implements Step {
    public static readonly MODEL_VERSION = `speaker-arbitration@${SpeakerArbitrationPrompt.VERSION}`;
    /** The LLM alone: the throttle frees Whisper and the CAM++ model first, so
     * this figure never stacks with the diarization pass. */
    public static readonly ESTIMATED_RAM_BYTES = 2_900_000_000;

    public readonly key = StepKey.SpeakerArbitration;
    public readonly dependsOn: readonly StepKey[] = [StepKey.SpeakerAttribution];
    public readonly cursorUnit = CursorUnit.ClipIndex;
    public readonly modelVersion = SpeakerArbitrationStep.MODEL_VERSION;
    public readonly isCoveredByExistingTranscription = false;
    public readonly requirements: StepRequirements = new StepRequirements({
        capabilities: [LlmRunner.CAPABILITY],
        estimatedRamBytes: SpeakerArbitrationStep.ESTIMATED_RAM_BYTES,
        canUseAccelerator: false,
    });

    /** Low temperature and a short cap: a JSON of a few decisions never needs
     * more, and a long generation only gives the model room to drift. */
    private static readonly GENERATION_CONFIG: llm.LLMGenerationConfig = {
        enableThinking: false,
        maxNewTokens: 200,
        temperature: 0.1,
    };

    public constructor(
        private readonly encounterRepository: EncounterRepository,
        private readonly collator: EncounterCollator,
        private readonly requestBuilder: LlmArbitrationRequestBuilder,
        private readonly prompt: SpeakerArbitrationPrompt,
        private readonly consensus: SpeakerArbitrationConsensus,
        private readonly modelConfigResolver: ModelConfigResolver,
        private readonly logger: AppLogger,
    ) {}

    public async hasPersistedOutput(encounterId: string): Promise<boolean> {
        const transcription = await this.findTranscription(encounterId);

        return transcription?.hasSpeakerArbitration() ?? false;
    }

    public async getPersistedCursorOf(_encounter: Encounter): Promise<number> {
        return 0;
    }

    /** One job per encounter: ready at cursor zero once the diarization
     * produced its labels AND the LLM is installed locally. A missing LLM
     * completes the item without a job - the arbitration is an enrichment, the
     * transcript already stands. */
    public async isJobReady(encounterId: string, cursor: number): Promise<boolean> {
        if (cursor !== 0) {
            return false;
        }
        if (!(await this.encounterRepository.existsTranscription(encounterId))) {
            return false;
        }

        return this.modelConfigResolver.isInstalled(LlmRunner.CAPABILITY);
    }

    public async runJob(
        encounterId: string,
        cursor: number,
        _target: ComputeTarget,
        models: ReservedModels,
        signal: AbortSignal,
    ): Promise<number> {
        if (signal.aborted) {
            return cursor; // aborted before anything: the job persists nothing
        }
        const encounter = await this.requireEncounter(encounterId);
        const transcription = await this.encounterRepository.findTranscription(encounter);
        if (transcription === null) {
            return cursor; // the diarized output vanished under the item: nothing to arbitrate
        }
        const turns = transcription.getSpeechTurns();
        if (turns.length === 0) {
            return cursor + 1;
        }
        const requests = this.requestBuilder.build(turns, await this.collator.collate(encounter), encounter.getLanguageTag());
        if (requests.length === 0) {
            return cursor + 1;
        }

        const answers = this.ask(models.get<LlmModel>(LlmRunner.CAPABILITY).getRunner(), requests);
        const accepted = this.consensus.resolve(requests, answers.decisions);
        await this.encounterRepository.applySpeakerArbitration(encounter, this.applyTo(turns, accepted));

        this.logger.debug('[SpeakerArbitrationStep] encounter arbitrated', {
            encounterUuid: encounterId,
            nbTurns: turns.length,
            nbRequests: requests.length,
            nbProposals: answers.decisions.length,
            nbAccepted: accepted.length,
            nbRejectedRequests: answers.nbRejectedRequests,
            promptVersion: SpeakerArbitrationPrompt.VERSION,
            modelVersion: SpeakerArbitrationStep.MODEL_VERSION,
        });

        return cursor + 1;
    }

    /** Nothing is held open across jobs: the reserved LLM belongs to the
     * throttle's reservation, released when the pass stops. */
    public async releaseResources(): Promise<void> {
        // no resource to release: the throttle owns the LLM lifecycle
    }

    /** Only the arbitration overrides go: each turn carries its diarized label
     * again, the text, bounds and confidence stay. */
    public async clearOutput(encounterId: string): Promise<void> {
        await this.encounterRepository.resetSpeakerArbitration(encounterId);
    }

    /** One prompt per request, one strict parse: a rejected answer leaves its
     * group untouched, never a half-applied decision. */
    private ask(llm: LlmRunner, requests: readonly LlmArbitrationRequest[]): SpeakerArbitrationAnswers {
        const decisions: SpeakerArbitrationDecision[] = [];
        let nbRejectedRequests = 0;
        for (const request of requests) {
            const turnIdsByIndex = new Map(
                request.turns.map((arbitrationTurn, index) => [index + 1, arbitrationTurn.turn.id] as const),
            );
            try {
                decisions.push(...SpeakerArbitrationReply.parse(this.generate(llm, request), turnIdsByIndex).decisions);
            } catch {
                nbRejectedRequests += 1;
            }
        }

        return new SpeakerArbitrationAnswers(decisions, nbRejectedRequests);
    }

    private generate(llm: LlmRunner, request: LlmArbitrationRequest): string {
        let answer = '';
        llm.generateChat(this.prompt.render(request), SpeakerArbitrationStep.GENERATION_CONFIG, (token) => {
            answer += token;
        });

        return answer;
    }

    private applyTo(
        turns: readonly SpeechTurn[],
        accepted: readonly SpeakerArbitrationDecision[],
    ): readonly SpeechTurn[] {
        const labelsByTurnId = new Map(accepted.map((decision) => [decision.turnId, decision.speakerLabel]));

        return turns.map((turn) => {
            const speakerLabel = labelsByTurnId.get(turn.id);

            return speakerLabel === undefined ? turn : SpeechTurn.withArbitratedSpeaker(turn, speakerLabel);
        });
    }

    private async findTranscription(encounterId: string): Promise<Transcription | null> {
        const encounter = await this.encounterRepository.findOne({ uuid: encounterId });

        return encounter == null ? null : this.encounterRepository.findTranscription(encounter);
    }

    private async requireEncounter(encounterId: string): Promise<Encounter> {
        const encounter = await this.encounterRepository.findOne({ uuid: encounterId });
        if (encounter == null) {
            throw new PipelineException(`The speaker arbitration step found no encounter ${encounterId}`);
        }

        return encounter;
    }
}

Container.register(
    SpeakerArbitrationStep,
    () =>
        new SpeakerArbitrationStep(
            Container.get(EncounterRepository),
            Container.get(EncounterCollator),
            Container.get(LlmArbitrationRequestBuilder),
            Container.get(SpeakerArbitrationPrompt),
            Container.get(SpeakerArbitrationConsensus),
            Container.get(ModelConfigResolver),
            Container.get(AppLogger),
        ),
);
