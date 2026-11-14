import { Speaker } from '@/Components/Kit/Speaker';
import { AnalysisStage } from '@/Screen/Display/AnalysisStage';
import { DeviceRequirement } from '@/Screen/Display/DeviceRequirement';
import { LanguageOption } from '@/Screen/Display/LanguageOption';
import { ModelDownload } from '@/Screen/Display/ModelDownload';
import { QueuedEncounter } from '@/Screen/Display/QueuedEncounter';
import { RunningEncounter } from '@/Screen/Display/RunningEncounter';
import { EncounterPreview } from '@/Screen/Display/EncounterPreview';
import { EncounterRow } from '@/Screen/Display/EncounterRow';
import { StageState } from '@/Screen/Display/StageState';
import { StorageShare } from '@/Screen/Display/StorageShare';
import { PatientStatus } from '@/Screen/Display/PatientStatus';
import { PatientSummary } from '@/Screen/Display/PatientSummary';
import { TranscriptLine } from '@/Screen/Display/TranscriptLine';

describe('EncounterPreview', () => {
    it('takes the initial of the pseudonym', () => {
        expect(EncounterPreview.create('1', 'Subject Lotus', 'Yesterday', '…').getInitial()).toBe('L');
    });

    it('returns an empty initial for an empty name', () => {
        expect(EncounterPreview.create('1', '', 'Yesterday', '…').getInitial()).toBe('');
    });
});

describe('PatientSummary', () => {
    it('has no status by default', () => {
        const patient = PatientSummary.create('1', 'Subject Elm', '6 months ago', '5 encounters');
        expect(patient.hasStatus()).toBe(false);
        expect(patient.getInitial()).toBe('E');
    });

    it('reports a pending status', () => {
        const patient = PatientSummary.create('1', 'Subject Cedar', '9 days ago', '1 encounter', PatientStatus.NewVoice, 'New voice');
        expect(patient.hasStatus()).toBe(true);
    });

    it('returns an empty initial for an empty name', () => {
        expect(PatientSummary.create('1', '', '', '').getInitial()).toBe('');
    });
});

describe('TranscriptLine', () => {
    const lines = [
        TranscriptLine.create(Speaker.Patient, 'a', '00:01'),
        TranscriptLine.create(Speaker.Patient, 'b', '00:02'),
        TranscriptLine.create(Speaker.Therapist, 'c', '00:03'),
    ];

    it('is first of group at the start of the transcript', () => {
        expect(TranscriptLine.isFirstOfGroup(lines, 0)).toBe(true);
    });

    it('is not first of group when the same speaker continues', () => {
        expect(TranscriptLine.isFirstOfGroup(lines, 1)).toBe(false);
    });

    it('is first of group when the speaker changes', () => {
        expect(TranscriptLine.isFirstOfGroup(lines, 2)).toBe(true);
    });

    it('is not last of group when the same speaker continues', () => {
        expect(TranscriptLine.isLastOfGroup(lines, 0)).toBe(false);
    });

    it('is last of group when the speaker changes', () => {
        expect(TranscriptLine.isLastOfGroup(lines, 1)).toBe(true);
    });

    it('is last of group at the end of the transcript', () => {
        expect(TranscriptLine.isLastOfGroup(lines, 2)).toBe(true);
    });
});

describe('AnalysisStage', () => {
    it('needs an answer only when asking', () => {
        expect(AnalysisStage.create('Recognition', '', StageState.Ask).needsAnswer()).toBe(true);
        expect(AnalysisStage.create('Transcription', '', StageState.Done).needsAnswer()).toBe(false);
    });
});

describe('ModelDownload', () => {
    it('clamps progress above one', () => {
        expect(ModelDownload.create('ASR', '', 1.4).progress).toBe(1);
    });

    it('clamps progress below zero', () => {
        expect(ModelDownload.create('ASR', '', -0.2).progress).toBe(0);
    });

    it('is complete at full progress', () => {
        expect(ModelDownload.create('ASR', '', 1).isComplete()).toBe(true);
        expect(ModelDownload.create('ASR', '', 0.5).isComplete()).toBe(false);
    });
});

describe('QueuedEncounter', () => {
    it('is interrupted when it carries a progress', () => {
        expect(QueuedEncounter.create('1', 'Tue.', '', 63).isInterrupted()).toBe(true);
    });

    it('is not interrupted by default', () => {
        expect(QueuedEncounter.create('1', 'Yesterday', '55 min').isInterrupted()).toBe(false);
    });
});

describe('RunningEncounter', () => {
    it('clamps the running progress', () => {
        expect(RunningEncounter.create('Today', '48 min', [], 2).runningProgress).toBe(1);
        expect(RunningEncounter.create('Today', '48 min', [], -1).runningProgress).toBe(0);
    });
});

describe('EncounterRow', () => {
    it('has no note by default', () => {
        expect(EncounterRow.create('1', 'Wed.', '49 min', '…').hasNote).toBe(false);
    });
});

describe('DeviceRequirement', () => {
    it('keeps the comparison', () => {
        const requirement = DeviceRequirement.create('Memory', '6 GB', '3 GB', false);
        expect(requirement.isMet).toBe(false);
        expect(requirement.actual).toBe('3 GB');
    });
});

describe('StorageShare', () => {
    it('keeps its size in megabytes', () => {
        expect(StorageShare.create('Models', '760 MB', 760, '#000000').megabytes).toBe(760);
    });
});

describe('LanguageOption', () => {
    it('keeps the code and its label', () => {
        const option = LanguageOption.create('fr', 'French');
        expect(option.code).toBe('fr');
        expect(option.label).toBe('French');
    });
});
