import {
    AsrOrigin,
    IntensityMeasure,
    PitchMeasure,
    SpeakerAttribution,
    SpeechRateMeasure,
    SpeechTurn,
    TurnProsodyMeasure,
    VoiceQuality,
    VoicedFrameShare,
} from '@/Entity';
import { TurnProsodyRecord } from '@/Entity/TurnProsodyRecord';

describe('TurnProsodyRecord (entity)', () => {
    it('applies neutral defaults on construction', () => {
        const metrics = new TurnProsodyRecord({ encounterId: 'e-1' });

        expect(metrics.getUuid()).toHaveLength(36);
        expect(metrics.getEncounterId()).toBe('e-1');
        expect(metrics.getTurnId()).toBe('');
        expect(metrics.getSegmentIndex()).toBe(0);
        expect(metrics.getSpeakerLabel()).toBe('');
        expect(metrics.getStartTime()).toBe(0);
        expect(metrics.getEndTime()).toBe(0);
        expect(metrics.getNbFrames()).toBe(0);
        expect(metrics.getVoicedRatio()).toBe(0);
        expect(metrics.getMedianPitchHz()).toBe(0);
        expect(metrics.getPitchDispersionSemitones()).toBe(0);
        expect(metrics.getAverageIntensityDbfs()).toBe(0);
        expect(metrics.getIntensityDispersionDb()).toBe(0);
        expect(metrics.getSpeakingRateWordsPerMinute()).toBe(0);
        expect(metrics.getNbSyllables()).toBeNull();
        expect(metrics.getPitchHistogram()).toBeNull();
        expect(metrics.getModelName()).toBe('');
        expect(metrics.getModelVersion()).toBe('');
        expect(metrics.getDspVersion()).toBe('');
    });

    it('keeps every measure of an attributed turn', () => {
        const metrics = new TurnProsodyRecord({
            encounterId: 'e-1',
            turnId: 'turn-1',
            segmentIndex: 2,
            speakerLabel: 'patient',
            startTime: 1_000,
            endTime: 2_000,
            nbFrames: 15,
            voicedRatio: 0.6,
            medianPitchHz: 185,
            pitchDispersionSemitones: 1.8,
            averageIntensityDbfs: -26.3,
            intensityDispersionDb: 2.2,
            speakingRateWordsPerMinute: 144,
            nbSyllables: 17,
            modelName: 'crepe-tiny',
            modelVersion: '1.0.0',
            dspVersion: 'prosody-dsp@1.0.0',
            uuid: 'uuid-1',
        });

        expect(metrics.getUuid()).toBe('uuid-1');
        expect(metrics.getTurnId()).toBe('turn-1');
        expect(metrics.getSegmentIndex()).toBe(2);
        expect(metrics.getSpeakerLabel()).toBe('patient');
        expect(metrics.getStartTime()).toBe(1_000);
        expect(metrics.getEndTime()).toBe(2_000);
        expect(metrics.getNbFrames()).toBe(15);
        expect(metrics.getVoicedRatio()).toBe(0.6);
        expect(metrics.getMedianPitchHz()).toBe(185);
        expect(metrics.getPitchDispersionSemitones()).toBe(1.8);
        expect(metrics.getAverageIntensityDbfs()).toBe(-26.3);
        expect(metrics.getIntensityDispersionDb()).toBe(2.2);
        expect(metrics.getSpeakingRateWordsPerMinute()).toBe(144);
        expect(metrics.getNbSyllables()).toBe(17);
        expect(metrics.getModelName()).toBe('crepe-tiny');
        expect(metrics.getModelVersion()).toBe('1.0.0');
        expect(metrics.getDspVersion()).toBe('prosody-dsp@1.0.0');
    });

    it('builds a full turn row from a turn and its measure', () => {
        const turn = new SpeechTurn('turn-1', 1_000, 2_000, 'texte', 0.9, new SpeakerAttribution('patient', 1), new AsrOrigin('fr', 2));
        const measure = new TurnProsodyMeasure(
            new VoicedFrameShare(15, 0.6),
            new PitchMeasure(185, 1.8, [1, 2, 3]),
            new IntensityMeasure(-26.3, 2.2),
            new SpeechRateMeasure(144, 17),
            new VoiceQuality(-12.5, 8.2),
        );

        const metrics = TurnProsodyRecord.createForTurn(
            'e-1',
            turn,
            measure,
            'crepe-tiny',
            '1.0.0',
            'prosody-dsp@2.2.0',
        );

        expect(metrics.getEncounterId()).toBe('e-1');
        expect(metrics.getTurnId()).toBe('turn-1');
        expect(metrics.getSegmentIndex()).toBe(2);
        expect(metrics.getSpeakerLabel()).toBe('patient');
        expect(metrics.getStartTime()).toBe(1_000);
        expect(metrics.getEndTime()).toBe(2_000);
        expect(metrics.getNbFrames()).toBe(15);
        expect(metrics.getVoicedRatio()).toBe(0.6);
        expect(metrics.getMedianPitchHz()).toBe(185);
        expect(metrics.getPitchDispersionSemitones()).toBe(1.8);
        expect(metrics.getAverageIntensityDbfs()).toBe(-26.3);
        expect(metrics.getIntensityDispersionDb()).toBe(2.2);
        expect(metrics.getSpeakingRateWordsPerMinute()).toBe(144);
        expect(metrics.getNbSyllables()).toBe(17);
        expect(metrics.getPitchHistogram()).toEqual([1, 2, 3]);
        expect(metrics.getPitchHistogram()).not.toBe(measure.pitch.histogram);
        expect(metrics.getHighFrequencyEnergyRatioDb()).toBe(-12.5);
        expect(metrics.getVoicePeriodicityDb()).toBe(8.2);
        expect(metrics.getModelName()).toBe('crepe-tiny');
        expect(metrics.getModelVersion()).toBe('1.0.0');
        expect(metrics.getDspVersion()).toBe('prosody-dsp@2.2.0');
    });

    it('builds an intensity-only turn row with the unfilled measures neutral', () => {
        const turn = new SpeechTurn('turn-1', 1_000, 2_000, 'texte', 0.9, new SpeakerAttribution('therapist', 1), new AsrOrigin('fr', 2));

        const metrics = TurnProsodyRecord.createIntensityOnlyForTurn(
            'e-1',
            turn,
            -26.3,
            2.2,
            'prosody-dsp@2.2.0',
        );

        expect(metrics.getEncounterId()).toBe('e-1');
        expect(metrics.getTurnId()).toBe('turn-1');
        expect(metrics.getSegmentIndex()).toBe(2);
        expect(metrics.getSpeakerLabel()).toBe('therapist');
        expect(metrics.getStartTime()).toBe(1_000);
        expect(metrics.getEndTime()).toBe(2_000);
        expect(metrics.getNbFrames()).toBe(0);
        expect(metrics.getVoicedRatio()).toBe(0);
        expect(metrics.getMedianPitchHz()).toBe(0);
        expect(metrics.getPitchDispersionSemitones()).toBe(0);
        expect(metrics.getAverageIntensityDbfs()).toBe(-26.3);
        expect(metrics.getIntensityDispersionDb()).toBe(2.2);
        expect(metrics.getSpeakingRateWordsPerMinute()).toBe(0);
        expect(metrics.getNbSyllables()).toBeNull();
        expect(metrics.getPitchHistogram()).toBeNull();
        expect(metrics.getHighFrequencyEnergyRatioDb()).toBeNull();
        expect(metrics.getVoicePeriodicityDb()).toBeNull();
        expect(metrics.getModelName()).toBe('');
        expect(metrics.getModelVersion()).toBe('');
        expect(metrics.getDspVersion()).toBe('prosody-dsp@2.2.0');
    });

    it('overwrites the measure in place, keeping the row identity', () => {
        const metrics = new TurnProsodyRecord({ uuid: 'uuid-1', encounterId: 'e-1', turnId: 'turn-1', medianPitchHz: 150 });
        const next = new TurnProsodyRecord({
            uuid: 'uuid-2',
            encounterId: 'e-1',
            turnId: 'turn-1',
            speakerLabel: 'therapist',
            startTime: 1_000,
            endTime: 2_000,
            nbFrames: 15,
            voicedRatio: 0.6,
            medianPitchHz: 185,
            pitchDispersionSemitones: 1.8,
            averageIntensityDbfs: -26.3,
            intensityDispersionDb: 2.2,
            speakingRateWordsPerMinute: 144,
            nbSyllables: 21,
            modelName: 'crepe-tiny',
            modelVersion: '1.0.0',
            dspVersion: 'prosody-dsp@1.0.0',
        });

        metrics.applyMeasurements(next);

        expect(metrics.getUuid()).toBe('uuid-1');
        expect(metrics.getSpeakerLabel()).toBe('therapist');
        expect(metrics.getNbFrames()).toBe(15);
        expect(metrics.getMedianPitchHz()).toBe(185);
        expect(metrics.getAverageIntensityDbfs()).toBe(-26.3);
        expect(metrics.getSpeakingRateWordsPerMinute()).toBe(144);
        expect(metrics.getNbSyllables()).toBe(21);
    });
});
