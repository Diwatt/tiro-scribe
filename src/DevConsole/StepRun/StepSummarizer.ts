import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import { StepKey } from '@/Entity/Value/StepKey';
import { ProsodyMeasureKind } from '@/Pipeline';
import { EncounterProsodyMeasurementLoader } from '@/Pipeline/Prosody/Reading/EncounterProsodyMeasurementLoader';
import { AsrSegmentRepository } from '@/Repository/AsrSegmentRepository';
import { EncounterAcousticQualityRepository } from '@/Repository/EncounterAcousticQualityRepository';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';

/**
 * Reads what one pipeline step left on an encounter and writes the summary line the StepRun tab
 * shows: the phrase total of vad, the segment count, the first turns, the prosody measures, the
 * summary state or a plain notice for the steps without a readable outcome.
 */
export class StepSummarizer {
    public constructor(
        private readonly encounterRepository: EncounterRepository,
        private readonly spokenPhraseRepository: SpokenPhraseRepository,
        private readonly asrSegmentRepository: AsrSegmentRepository,
        private readonly acousticQualityRepository: EncounterAcousticQualityRepository,
        private readonly prosodyMeasurementLoader: EncounterProsodyMeasurementLoader,
    ) {}

    public async summarize(encounter: Encounter, stepKey: StepKey): Promise<string> {
        const encounterId = encounter.getUuid();
        switch (stepKey) {
            case StepKey.Vad: {
                const phrases = await this.spokenPhraseRepository.findByEncounter(encounterId);
                const totalDurationMs = phrases.reduce(
                    (total, phrase) => total + (phrase.getEndMs() - phrase.getStartMs()),
                    0,
                );

                return `${phrases.length} phrase(s) · ${Math.round(totalDurationMs)} ms`;
            }
            case StepKey.AsrSegmentPlanning: {
                const segments = await this.asrSegmentRepository.findByEncounter(encounterId);

                return `${segments.length} segment(s)`;
            }
            case StepKey.Asr: {
                const transcription = await this.encounterRepository.findTranscription(encounter);
                const turns = transcription?.getSpeechTurns() ?? [];
                const firstText = turns[0]?.text.trim().slice(0, 80) ?? '';

                return firstText.length > 0 ? `${turns.length} turn(s) · "${firstText}…"` : `${turns.length} turn(s)`;
            }
            case StepKey.SpeakerAttribution: {
                const transcription = await this.encounterRepository.findTranscription(encounter);
                const turns = transcription?.getSpeechTurns() ?? [];
                const nbPatient = turns.filter((turn) => turn.speakerLabel === 'patient').length;
                const nbTherapist = turns.filter((turn) => turn.speakerLabel === 'therapist').length;

                return `patient ${nbPatient} · therapist ${nbTherapist} · unknown ${turns.length - nbPatient - nbTherapist}`;
            }
            case StepKey.Prosody: {
                return this.summarizeProsody(encounter);
            }
            case StepKey.EncounterSummary: {
                const summary = await this.encounterRepository.findEncounterSummary(encounterId);
                if (summary === null) {
                    return 'no summary yet';
                }
                const excerpt = summary.getText().trim().slice(0, 80);

                return `${summary.isSummarized() ? 'complete' : 'incomplete'} · ${summary.getBlocks().length} block(s) · "${excerpt}…"`;
            }
            default: {
                return 'no summary available';
            }
        }
    }

    private async summarizeProsody(encounter: Encounter): Promise<string> {
        const measurement = await this.prosodyMeasurementLoader.load(encounter);
        const quality = await this.acousticQualityRepository.findByEncounter(encounter.getUuid());
        const format = (value: number | null): string =>
            value === null || !Number.isFinite(value) ? 'n/a' : String(Math.round(value * 100) / 100);
        const lines = [
            `articulationRate: ${format(measurement.getValue(ProsodyMeasureKind.ArticulationRate))} syll/s`,
            `pauseRatio: ${format(measurement.getValue(ProsodyMeasureKind.PauseRatio))} %`,
            `medianPauseDuration: ${format(measurement.getValue(ProsodyMeasureKind.MedianPauseDuration))} s`,
            `pitchRangeSemitones: ${format(measurement.getValue(ProsodyMeasureKind.PitchRangeSemitones))} st`,
            `medianPitch: ${format(measurement.getValue(ProsodyMeasureKind.MedianPitch))} Hz`,
            `responseDelay: ${format(measurement.getValue(ProsodyMeasureKind.ResponseDelay))} s`,
            `snrDb: ${format(quality?.getSignalToNoiseDb() ?? null)} dB · deviceModel: ${quality?.getDeviceModel() ?? 'n/a'}`,
            `voiceActivityIntervals: ${quality?.getVoiceActivityIntervals()?.length ?? 0}`,
            `rejectedMeasures: ${measurement.rejected.length} · nbExcludedTurns: ${measurement.turnCoverage.nbExcludedTurns}`,
        ];

        return lines.join('\n');
    }
}

Container.register(
    StepSummarizer,
    () =>
        new StepSummarizer(
            Container.get(EncounterRepository),
            Container.get(SpokenPhraseRepository),
            Container.get(AsrSegmentRepository),
            Container.get(EncounterAcousticQualityRepository),
            Container.get(EncounterProsodyMeasurementLoader),
        ),
);
