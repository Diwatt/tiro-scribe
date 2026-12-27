jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import type { AppLogger } from '@/Core/AppLogger';
import { Encounter, Patient, SpeechTurn, Transcription } from '@/Entity';
import { Localization } from '@/Localization';
import type { Clock } from '@/Pipeline';
import type { EncounterRepository, PatientRepository } from '@/Repository';
import { EncounterScreenDisplay } from '@/Screen/Display/Encounter/EncounterScreenDisplay';
import { TurnTimingResolver } from '@/Screen/Display/Encounter/TurnTimingResolver';
import { PatientDisplay } from '@/Screen/Display/Patient/PatientDisplay';
import { PatientSheetState } from '@/State/PatientSheetState';

dayjs.extend(utc);

const localization = new Localization();
const display = new PatientDisplay(localization, new EncounterScreenDisplay(localization, new TurnTimingResolver()));
const NOW_MS = dayjs.utc('2026-03-04T10:00:00Z').valueOf();

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

const NEWEST = new Encounter({ uuid: 'enc-new', patientId: 'patient-b', createdAt: dayjs.utc('2026-03-01T10:00:00Z') });
const OLDEST = new Encounter({ uuid: 'enc-old', patientId: 'patient-b', createdAt: dayjs.utc('2026-01-01T10:00:00Z') });

const makeState = (encounters: Encounter[] = [NEWEST, OLDEST]) => {
    const logger = makeLogger();
    const transcription = new Transcription({
        encounterId: 'enc-old',
        speechTurns: [new SpeechTurn('turn-1', 0, 1_000, 'Opening words', 'patient', 1)],
    });
    const encounterRepository = {
        findByPatient: jest.fn().mockResolvedValue(encounters),
        findTranscription: jest.fn(async (encounter: Encounter) =>
            encounter.getUuid() === 'enc-old' ? transcription : null,
        ),
    };
    const state = new PatientSheetState(
        {
            findAllInCreationOrder: jest.fn().mockResolvedValue([new Patient({ uuid: 'patient-a' }), new Patient({ uuid: 'patient-b' })]),
        } as unknown as PatientRepository,
        encounterRepository as unknown as EncounterRepository,
        display,
        { now: () => NOW_MS, sleep: jest.fn() } as unknown as Clock,
        logger,
    );

    return { state, logger, encounterRepository };
};

describe('PatientSheetState.load', () => {
    it('puts the last encounter forward and lists the earlier ones', async () => {
        const { state } = makeState();

        await state.load('patient-b');

        const snapshot = state.snapshot$.get();
        expect(snapshot.isLoading).toBe(false);
        expect(snapshot.name).toBe(display.getPseudonymOf(2));
        expect(snapshot.nbEncounters).toBe(2);
        expect(snapshot.facts).toHaveLength(3);
        expect(snapshot.lastEncounterId).toBe('enc-new');
        expect(snapshot.lastAgo).toBe(display.getAgoOf(NEWEST.getCreatedAt(), dayjs(NOW_MS)));
        expect(snapshot.lastTitle).toBe(display.getTitleOf(NEWEST));
        expect(snapshot.previous.map((row) => row.id)).toEqual(['enc-old']);
        expect(snapshot.previous[0].excerpt).toBe('Opening words');
    });

    it('leaves the last encounter blank for a patient without encounters', async () => {
        const { state } = makeState([]);

        await state.load('patient-b');

        const snapshot = state.snapshot$.get();
        expect(snapshot.lastEncounterId).toBeNull();
        expect(snapshot.lastAgo).toBe('');
        expect(snapshot.lastTitle).toBe('');
        expect(snapshot.previous).toEqual([]);
    });

    it('fails on an unknown patient', async () => {
        const { state, logger } = makeState();

        await state.load('patient-unknown');

        expect(state.snapshot$.get().error).toBe('Patient not found: patient-unknown');
        expect(logger.error).toHaveBeenCalledWith('[PatientSheetState] load failed', {
            patientUuid: 'patient-unknown',
            message: 'Patient not found: patient-unknown',
        });
    });

    it('leaves the excerpt empty while an encounter has no transcription', async () => {
        const encounterWithoutTranscription = new Encounter({
            uuid: 'enc-pending',
            patientId: 'patient-b',
            createdAt: dayjs.utc('2026-02-01T10:00:00Z'),
        });
        const { state } = makeState([NEWEST, encounterWithoutTranscription]);

        await state.load('patient-b');

        expect(state.snapshot$.get().previous[0].excerpt).toBe('');
    });
});
