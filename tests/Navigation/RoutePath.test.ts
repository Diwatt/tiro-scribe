import { Route, RouteName, RoutePath } from '@/Navigation';

describe('RoutePath', () => {
    it.each([
        ['ANALYSIS', RoutePath.ANALYSIS, RouteName.Analysis, '/main/analysis/:encounterUuid'],
        ['DEV_CONSOLE', RoutePath.DEV_CONSOLE, RouteName.DevConsole, '/dev-console'],
        ['DEV_OVERLAY', RoutePath.DEV_OVERLAY, RouteName.DevOverlay, '/dev-overlay'],
        ['ENCOUNTER', RoutePath.ENCOUNTER, RouteName.Encounter, '/main/encounter/:encounterUuid'],
        [
            'ENCOUNTER_EXPORT',
            RoutePath.ENCOUNTER_EXPORT,
            RouteName.EncounterExporter,
            '/main/encounter-export/:encounterUuid',
        ],
        ['ENCOUNTER_NOTE', RoutePath.ENCOUNTER_NOTE, RouteName.EncounterNote, '/main/encounter-note/:encounterUuid'],
        [
            'NOTE_COMPARISON',
            RoutePath.NOTE_COMPARISON,
            RouteName.NoteComparison,
            '/main/note-comparison/:encounterUuid',
        ],
        ['ENCOUNTER_SAVED', RoutePath.ENCOUNTER_SAVED, RouteName.EncounterSaved, '/main/encounter-saved'],
        ['ENCOUNTERS', RoutePath.ENCOUNTERS, RouteName.Encounters, '/main/encounters'],
        ['HOME', RoutePath.HOME, RouteName.Home, '/main'],
        ['IDENTIFICATION', RoutePath.IDENTIFICATION, RouteName.Identification, '/main/identify/:encounterUuid'],
        ['INCOMPATIBLE', RoutePath.INCOMPATIBLE, RouteName.Incompatible, '/incompatible'],
        ['KIT_CODE', RoutePath.KIT_CODE, RouteName.KitCode, '/kit-code'],
        ['KIT_MISSING', RoutePath.KIT_MISSING, RouteName.KitMissing, '/kit-missing'],
        ['KIT_NEW_PASSWORD', RoutePath.KIT_NEW_PASSWORD, RouteName.KitNewPassword, '/kit-new-password'],
        ['MODELS', RoutePath.MODELS, RouteName.Models, '/main/models'],
        ['ONBOARDING', RoutePath.ONBOARDING, RouteName.Onboarding, '/onboarding'],
        ['PATIENT', RoutePath.PATIENT, RouteName.Patient, '/main/patient/:patientUuid'],
        ['PATIENTS', RoutePath.PATIENTS, RouteName.Patients, '/main/patients'],
        ['PRE_ENCOUNTER', RoutePath.PRE_ENCOUNTER, RouteName.PreEncounter, '/main/pre-encounter'],
        ['QUEUE', RoutePath.QUEUE, RouteName.Queue, '/main/queue'],
        ['RECORDING', RoutePath.RECORDING, RouteName.Recording, '/main/recording'],
        ['RECOVERY', RoutePath.RECOVERY, RouteName.Recovery, '/recovery'],
        ['ROOT', RoutePath.ROOT, RouteName.Root, '/'],
        ['SCENARIO_LOADER', RoutePath.SCENARIO_LOADER, RouteName.ScenarioLoader, '/scenario-loader'],
        ['SETTINGS', RoutePath.SETTINGS, RouteName.Settings, '/main/settings'],
        ['SETTINGS_PROCESSING', RoutePath.SETTINGS_PROCESSING, RouteName.SettingsProcessing, '/main/settings-processing'],
        ['SETTINGS_PROFILE', RoutePath.SETTINGS_PROFILE, RouteName.SettingsProfile, '/main/settings-profile'],
        ['SETTINGS_SECURITY', RoutePath.SETTINGS_SECURITY, RouteName.SettingsSecurity, '/main/settings-security'],
        ['SETTINGS_STORAGE', RoutePath.SETTINGS_STORAGE, RouteName.SettingsStorage, '/main/settings-storage'],
        ['SETTINGS_VOICE', RoutePath.SETTINGS_VOICE, RouteName.SettingsVoice, '/main/settings-voice'],
        ['PATIENT_SEARCH', RoutePath.PATIENT_SEARCH, RouteName.PatientSearch, '/main/patient-search/:patientUuid'],
        ['UNLOCK', RoutePath.UNLOCK, RouteName.Unlock, '/unlock'],
        ['VOICE_HISTORY', RoutePath.VOICE_HISTORY, RouteName.VoiceHistory, '/main/voice-history/:patientUuid'],
    ])('%s is the %s route', (_label, route, name, pattern) => {
        expect(route).toBeInstanceOf(Route);
        expect(route.name).toBe(name);
        expect(route.pattern).toBe(pattern);
    });

    it('builds the encounter path with its parameters', () => {
        expect(RoutePath.ENCOUNTER.getPath({ encounterUuid: 'enc-1', focusStartMs: 134_000 })).toBe(
            '/main/encounter/enc-1?focusStartMs=134000',
        );
    });

    it('builds the encounter saved path with encoded parameters', () => {
        expect(
            RoutePath.ENCOUNTER_SAVED.getPath({ duration: '1:02', range: '10:00 -> 10:02' }),
        ).toBe('/main/encounter-saved?duration=1%3A02&range=10%3A00%20-%3E%2010%3A02');
    });

    it('builds the recording path with the encoded patient id', () => {
        expect(RoutePath.RECORDING.getPath({ autoStart: true, patientId: 'patient/1' })).toBe(
            '/main/recording?autoStart=true&patientId=patient%2F1',
        );
    });

    it('builds the voice history path with its encounter', () => {
        expect(RoutePath.VOICE_HISTORY.getPath({ patientUuid: 'patient-1', encounterId: 'enc-1' })).toBe(
            '/main/voice-history/patient-1?encounterId=enc-1',
        );
    });
});
