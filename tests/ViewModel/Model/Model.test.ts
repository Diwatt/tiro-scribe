import { Speaker } from '@/Entity/Value/Speaker';
import { AnalysisStage } from '@/ViewModel/Queue/Value/AnalysisStage';
import { AnalysisStatus, AnalysisStatusKind } from '@/ViewModel/Queue/Value/AnalysisStatus';
import { ModelGroupKey } from '@/ViewModel/Model/Value/ModelGroupKey';
import { ModelRow, ModelRowState } from '@/ViewModel/Model/Value/ModelRow';
import { DeviceRequirement } from '@/Service/Value/DeviceRequirement';
import { LanguageOption } from '@/ViewModel/Onboarding/Value/LanguageOption';
import { QueuedEncounterView } from '@/ViewModel/Queue/Value/QueuedEncounterView';
import { RunningEncounterView } from '@/ViewModel/Queue/Value/RunningEncounterView';
import { EncounterPreviewView } from '@/ViewModel/Encounter/List/Value/EncounterPreviewView';
import { EncounterRow } from '@/ViewModel/Patient/Sheet/Value/EncounterRow';
import { AnalysisStageStatus } from '@/ViewModel/Queue/Value/AnalysisStageStatus';
import { StorageShare } from '@/ViewModel/Settings/Value/StorageShare';
import { PatientStatus } from '@/ViewModel/Patient/Value/PatientStatus';
import { PatientRowView } from '@/ViewModel/Patient/Value/PatientRowView';
import { TranscriptLine } from '@/ViewModel/Encounter/Sheet/Value/TranscriptLine';

describe('EncounterPreviewView', () => {
    it('keeps the patient initial and falls back to an empty one', () => {
        expect(new EncounterPreviewView('1', 'Subject Lotus', 'L', 'Yesterday', '…').patientInitial).toBe('L');
        expect(new EncounterPreviewView('1', '', '', 'Yesterday', '…').patientInitial).toBe('');
    });
});

describe('PatientRowView', () => {
    it('has no status by default', () => {
        const patient = new PatientRowView('1', 'Subject Elm', 'E', '6 months ago', '5 encounters');
        expect(patient.hasStatus()).toBe(false);
        expect(patient.patientInitial).toBe('E');
    });

    it('reports a pending status', () => {
        const patient = new PatientRowView('1', 'Subject Cedar', 'C', '9 days ago', '1 encounter', PatientStatus.NewVoice, 'New voice');
        expect(patient.hasStatus()).toBe(true);
    });
});

describe('TranscriptLine', () => {
    const lines = [
        TranscriptLine.create('line-0', Speaker.Patient, 'Subject', 'a', '00:01'),
        TranscriptLine.create('line-1', Speaker.Patient, 'Subject', 'b', '00:02'),
        TranscriptLine.create('line-2', Speaker.Therapist, 'You', 'c', '00:03'),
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
        expect(new AnalysisStage('Recognition', '', AnalysisStageStatus.Ask).isAsking()).toBe(true);
        expect(new AnalysisStage('Transcription', '', AnalysisStageStatus.Done).isAsking()).toBe(false);
    });

    it('reads a whole bar once the stage is done', () => {
        expect(new AnalysisStage('Transcription', '', AnalysisStageStatus.Done).getProgress(0.25)).toBe(1);
    });

    it('reads the running progress while the stage runs', () => {
        expect(new AnalysisStage('Transcription', '', AnalysisStageStatus.Running).getProgress(0.25)).toBe(0.25);
    });

    it('clamps the running progress between empty and whole', () => {
        const running = new AnalysisStage('Transcription', '', AnalysisStageStatus.Running);

        expect(running.getProgress(2)).toBe(1);
        expect(running.getProgress(-1)).toBe(0);
    });

    it('reads an empty bar while the stage is todo or asking', () => {
        expect(new AnalysisStage('Speakers', '', AnalysisStageStatus.Todo).getProgress(0.5)).toBe(0);
        expect(new AnalysisStage('Recognition', '', AnalysisStageStatus.Ask).getProgress(0.5)).toBe(0);
    });
});

describe('ModelRow', () => {
    it('is failed only in the failed state', () => {
        const failed = new ModelRow(ModelGroupKey.Summary, 'Mini-summary', 'gemma-4-e2b', ModelRowState.Failed, 'Failed', 0, '5 GB');
        const ready = new ModelRow(ModelGroupKey.Summary, 'Mini-summary', 'gemma-4-e2b', ModelRowState.Ready, 'Ready', 1, '5 GB');

        expect(failed.isFailed()).toBe(true);
        expect(ready.isFailed()).toBe(false);
    });
});

describe('AnalysisStatus', () => {
    it('is active only when the analysis runs now', () => {
        expect(new AnalysisStatus(AnalysisStatusKind.Active, 'Analyzing', null).isActive()).toBe(true);
        expect(new AnalysisStatus(AnalysisStatusKind.Waiting, 'In the queue', null).isActive()).toBe(false);
    });
});

describe('QueuedEncounterView', () => {
    it('is interrupted when it carries a progress', () => {
        expect(new QueuedEncounterView('1', 'Tue.', '', 63).isInterrupted()).toBe(true);
    });

    it('is not interrupted by default', () => {
        expect(new QueuedEncounterView('1', 'Yesterday', '55 min').isInterrupted()).toBe(false);
    });
});

describe('RunningEncounterView', () => {
    it('clamps the running progress', () => {
        expect(RunningEncounterView.create('Today', '48 min', '', [], 2, false, null).runningProgress).toBe(1);
        expect(RunningEncounterView.create('Today', '48 min', '', [], -1, false, null).runningProgress).toBe(0);
    });
});

describe('EncounterRow', () => {
    it('has no note by default', () => {
        expect(new EncounterRow('1', 'Wed.', '49 min', '…').hasNote).toBe(false);
    });
});

describe('DeviceRequirement', () => {
    it('keeps the comparison', () => {
        const requirement = new DeviceRequirement('Memory', '6 GB', '3 GB', false);
        expect(requirement.isMet).toBe(false);
        expect(requirement.actual).toBe('3 GB');
    });
});

describe('StorageShare', () => {
    it('keeps its size in megabytes', () => {
        expect(new StorageShare('Models', '760 MB', 760, '#000000').megabytes).toBe(760);
    });
});

describe('LanguageOption', () => {
    it('keeps the code and its label', () => {
        const option = new LanguageOption('fr', 'French');
        expect(option.code).toBe('fr');
        expect(option.label).toBe('French');
    });
});
