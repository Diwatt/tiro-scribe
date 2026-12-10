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
import { LlmArbitrationMotive } from '../LlmArbitration/Value/LlmArbitrationMotive';
import type { SpeakerArbitrationDecision } from '../LlmArbitration/Value/SpeakerArbitrationDecision';
import { SpeakerArbitrationAnswers } from '../LlmArbitration/Value/SpeakerArbitrationAnswers';
import { SpeakerArbitrationContext } from '../LlmArbitration/Value/SpeakerArbitrationContext';
import { SpeakerArbitrationReply } from '../LlmArbitration/Value/SpeakerArbitrationReply';
import type { SpeakerArbitrationSplitDecision } from '../LlmArbitration/Value/SpeakerArbitrationSplitDecision';
import type { SpeakerArbitrationVerdict } from '../LlmArbitration/Value/SpeakerArbitrationVerdict';
import { TurnWordTimeline } from '../LlmArbitration/Value/TurnWordTimeline';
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
        const verdict = this.consensus.resolve(requests, answers.decisions, answers.splits);
        await this.encounterRepository.applySpeakerArbitration(encounter, this.applyTo(turns, verdict));

        this.logger.debug('[SpeakerArbitrationStep] encounter arbitrated', {
            encounterUuid: encounterId,
            nbTurns: turns.length,
            nbRequests: requests.length,
            nbProposals: answers.decisions.length + answers.splits.length,
            nbAccepted: verdict.decisions.length + verdict.splits.length,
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
        const splits: SpeakerArbitrationSplitDecision[] = [];
        let nbRejectedRequests = 0;
        for (const request of requests) {
            try {
                const reply = SpeakerArbitrationReply.parse(
                    this.generate(llm, request),
                    SpeakerArbitrationStep.getContextOf(request),
                );
                decisions.push(...reply.decisions);
                splits.push(...reply.splits);
            } catch {
                nbRejectedRequests += 1;
            }
        }

        return new SpeakerArbitrationAnswers(decisions, splits, nbRejectedRequests);
    }

    /** What the reply contract needs: the printed index of every turn, the
     * words of each turn, and which turns the LLM may cut. Whisper persists no
     * word timings, so the timelines carry the proportional fallback. */
    private static getContextOf(request: LlmArbitrationRequest): SpeakerArbitrationContext {
        const turnIdsByIndex = new Map<number, string>();
        const timelinesByTurnId = new Map<string, TurnWordTimeline>();
        const mixedVoicesTurnIds = new Set<string>();
        request.turns.forEach((arbitrationTurn, index) => {
            turnIdsByIndex.set(index + 1, arbitrationTurn.turn.id);
            timelinesByTurnId.set(arbitrationTurn.turn.id, new TurnWordTimeline(arbitrationTurn.turn));
            if (arbitrationTurn.motive === LlmArbitrationMotive.MixedVoices) {
                mixedVoicesTurnIds.add(arbitrationTurn.turn.id);
            }
        });

        return new SpeakerArbitrationContext(turnIdsByIndex, timelinesByTurnId, mixedVoicesTurnIds);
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
        verdict: SpeakerArbitrationVerdict,
    ): readonly SpeechTurn[] {
        const labelsByTurnId = new Map(verdict.decisions.map((decision) => [decision.turnId, decision.speakerLabel]));
        const splitsByTurnId = new Map(verdict.splits.map((split) => [split.turnId, split]));
        const arbitrated: SpeechTurn[] = [];
        for (const turn of turns) {
            const split = splitsByTurnId.get(turn.id);
            const cut = split === undefined ? null : new TurnWordTimeline(turn).getCutOf(split.splitBeforeWord);
            if (split !== undefined && cut !== null) {
                const halves = SpeechTurn.split(
                    turn,
                    cut.splitAtMs,
                    cut.firstText,
                    cut.secondText,
                    split.firstSpeaker,
                    split.secondSpeaker,
                );
                arbitrated.push(halves.first, halves.second);
                continue;
            }
            const speakerLabel = labelsByTurnId.get(turn.id);
            arbitrated.push(speakerLabel === undefined ? turn : SpeechTurn.withArbitratedSpeaker(turn, speakerLabel));
        }

        return arbitrated;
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
