import { Speaker } from '../../src/Entity';
import { Fact } from '../../src/ViewModel/Patient/Value/Fact';
import { EncounterPreviewView } from '@/ViewModel/Encounter/List/Value/EncounterPreviewView';
import { TranscriptLine } from '@/ViewModel/Encounter/Sheet/Value/TranscriptLine';
import { PatientStatus } from '@/ViewModel/Patient/Value/PatientStatus';
import { PatientPreviewView } from '@/ViewModel/Patient/Value/PatientPreviewView';

/** Sample data for stories only. Pseudonyms and excerpts are invented. */
export class StoryFixture {
    public static readonly FACTS: ReadonlyArray<Fact> = [
        new Fact('First encounter', '11 March 2026'),
        new Fact('Average rhythm', 'every 15 days'),
        new Fact('Total time', '10 h 08'),
        new Fact('Average length', '51 min'),
    ];

    public static readonly LINES: ReadonlyArray<TranscriptLine> = [
        TranscriptLine.create('story-0', Speaker.Therapist, 'You', 'How has the week been since last time?', '02:14'),
        TranscriptLine.create('story-1', Speaker.Patient, 'Subject', 'Rather better. I sleep a little more, I wake up less at night.', '02:20'),
        TranscriptLine.create('story-2', Speaker.Therapist, 'You', 'What changed, in your view?', '02:41'),
        TranscriptLine.create('story-3', Speaker.Patient, 'Subject', 'I went back to work, mornings only. It makes me get up.', '02:47'),
        TranscriptLine.create('story-4', Speaker.Patient, 'Subject', 'And in the evening I am tired, so I stay off my phone.', '03:05'),
        TranscriptLine.create('story-5', Speaker.Therapist, 'You', 'And with your sister, could you talk again?', '03:18'),
        TranscriptLine.create('story-6', Speaker.Patient, 'Subject', 'Not really. We met on Sunday, it was tense.', '03:26'),
    ];

    public static readonly RECENT: ReadonlyArray<EncounterPreviewView> = [
        new EncounterPreviewView('r1', 'Subject Lotus', 'L', 'Yesterday', 'Back on the week, more regular sleep, work…'),
        new EncounterPreviewView('r2', 'Subject Cedar', 'C', 'Tue.', 'First encounter. Reason for consulting, context…'),
        new EncounterPreviewView('r3', 'Subject Lotus', 'L', '28 Oct.', 'Conflict with his sister, how it feels…'),
    ];

    public static readonly PATIENTS: ReadonlyArray<PatientPreviewView> = [
        new PatientPreviewView('a', 'Subject Lotus', 'L', '6 days ago', '12 encounters since March · every 15 days', PatientStatus.Analysing, 'Analysis running'),
        new PatientPreviewView('b', 'Subject Cedar', 'C', '9 days ago', '1 encounter', PatientStatus.NewVoice, 'New voice to confirm'),
        new PatientPreviewView('c', 'Subject Amber', 'A', '3 weeks ago', '7 encounters since January · every month'),
        new PatientPreviewView('d', 'Subject Willow', 'W', '2 months ago', '3 encounters since May'),
        new PatientPreviewView('e', 'Subject Elm', 'E', '6 months ago', '5 encounters since 2024 · every 6 months'),
    ];

    public static readonly SUMMARY =
        'Sleep more regular since returning to work half time. Less phone time in the evening. Still tense with his sister, met on Sunday.';
}
