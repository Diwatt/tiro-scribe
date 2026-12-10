import { SpeechStatement, SpeechWord } from 'on-device-speech';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity';
import { SpeechTurn } from '@/Entity';
import type { Transcription } from '@/Entity/Transcription';
import { EncounterCollator, TranscriptCollator } from '@/Pipeline';
import type { TrackStatementReader } from '@/Pipeline/Collation/TrackStatementReader';
import { Track } from '@/Pipeline/Collation/Value/Track';
import { TrackMode } from '@/Pipeline/Collation/Value/TrackMode';
import { TurnAgreement } from '@/Pipeline/Collation/Value/TurnAgreement';
import type { EncounterRepository } from '@/Repository/EncounterRepository';

const ENCOUNTER_ID = 'encounter-1';
const REFERENCE = 'asr-whisper-large-v3-turbo-int8';

const makeEncounter = (): Encounter =>
    ({
        getUuid: () => ENCOUNTER_ID,
        getLanguageTag: () => 'fr-FR',
    }) as unknown as Encounter;

const makeTranscription = (turns: SpeechTurn[]): Transcription =>
    ({
        getSpeechTurns: () => turns,
        getModelName: () => REFERENCE,
    }) as unknown as Transcription;

const whisperTurnOf = (text: string): SpeechTurn =>
    new SpeechTurn('t1', 0, 1200, text, SpeechTurn.UNATTRIBUTED_SPEAKER_LABEL, 0.9);

const sodaTrackOf = (words: SpeechWord[]): Track =>
    new Track('soda', TrackMode.Partial, [new SpeechStatement('Bonjour le monde', 0, 1200, words)]);

const sodaWordsOf = (): SpeechWord[] => [
    new SpeechWord('Bonjour', 0, 400, 0.9),
    new SpeechWord('le', 400, 560, 0.8),
    new SpeechWord('monde', 560, 1200, 0.7),
];

describe('EncounterCollator', () => {
    let transcription: Transcription | null;
    let tracks: Track[];
    let encounterRepository: { findTranscription: jest.Mock };
    let trackStatementReader: { readTracks: jest.Mock };

    const makeCollator = (): EncounterCollator =>
        new EncounterCollator(
            encounterRepository as unknown as EncounterRepository,
            trackStatementReader as unknown as TrackStatementReader,
            Container.get(TranscriptCollator),
        );

    beforeEach(() => {
        transcription = makeTranscription([whisperTurnOf('Bonjour le monde')]);
        tracks = [sodaTrackOf(sodaWordsOf())];
        encounterRepository = { findTranscription: jest.fn(async () => transcription) };
        trackStatementReader = { readTracks: jest.fn(async () => tracks) };
    });

    it('collates the attributed reference turns against the persisted native track', async () => {
        const collated = await makeCollator().collate(makeEncounter());

        expect(trackStatementReader.readTracks).toHaveBeenCalledWith(ENCOUNTER_ID);
        expect(collated?.referenceSourceId).toBe(REFERENCE);
        expect(collated?.locale).toBe('fr-FR');
        expect(collated?.tracks).toHaveLength(1);
        expect(collated?.turns[0]?.getAgreement()).toBe(TurnAgreement.Agreed);
        expect(collated?.turns[0]?.signals[0]?.sourceId).toBe('soda');
    });

    it('collates a whisper-only encounter with no signal at all', async () => {
        tracks = [];

        const collated = await makeCollator().collate(makeEncounter());

        expect(collated?.tracks).toEqual([]);
        expect(collated?.turns[0]?.getAgreement()).toBe(TurnAgreement.ReferenceOnly);
        expect(collated?.getCountOf(TurnAgreement.ReferenceOnly)).toBe(1);
    });

    it('answers null while the asr pass has not produced its reference turns', async () => {
        transcription = null;

        await expect(makeCollator().collate(makeEncounter())).resolves.toBeNull();
        expect(trackStatementReader.readTracks).not.toHaveBeenCalled();
    });
});
