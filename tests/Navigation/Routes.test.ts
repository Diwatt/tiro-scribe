import { Route, RouteName, Routes } from '@/Navigation';

describe('Routes', () => {
    it.each([
        ['ANALYSIS', Routes.ANALYSIS, RouteName.Analysis, '/main/analysis/:encounterUuid'],
        ['DEV_CONSOLE', Routes.DEV_CONSOLE, RouteName.DevConsole, '/dev-console'],
        ['DEV_OVERLAY', Routes.DEV_OVERLAY, RouteName.DevOverlay, '/dev-overlay'],
        ['ENCOUNTER', Routes.ENCOUNTER, RouteName.Encounter, '/main/encounter/:encounterUuid'],
        [
            'ENCOUNTER_EXPORT',
            Routes.ENCOUNTER_EXPORT,
            RouteName.EncounterExport,
            '/main/encounter-export/:encounterUuid',
        ],
        ['ENCOUNTER_SAVED', Routes.ENCOUNTER_SAVED, RouteName.EncounterSaved, '/main/encounter-saved'],
        ['ENCOUNTERS', Routes.ENCOUNTERS, RouteName.Encounters, '/main/encounters'],
        ['HOME', Routes.HOME, RouteName.Home, '/main'],
        ['IDENTIFICATION', Routes.IDENTIFICATION, RouteName.Identification, '/main/identify/:encounterUuid'],
        ['INCOMPATIBLE', Routes.INCOMPATIBLE, RouteName.Incompatible, '/incompatible'],
        ['KIT_CODE', Routes.KIT_CODE, RouteName.KitCode, '/kit-code'],
        ['KIT_MISSING', Routes.KIT_MISSING, RouteName.KitMissing, '/kit-missing'],
        ['KIT_NEW_PASSWORD', Routes.KIT_NEW_PASSWORD, RouteName.KitNewPassword, '/kit-new-password'],
        ['MODELS', Routes.MODELS, RouteName.Models, '/main/models'],
        ['ONBOARDING', Routes.ONBOARDING, RouteName.Onboarding, '/onboarding'],
        ['PATIENT', Routes.PATIENT, RouteName.Patient, '/main/patient/:patientUuid'],
        ['PATIENTS', Routes.PATIENTS, RouteName.Patients, '/main/patients'],
        ['PRE_ENCOUNTER', Routes.PRE_ENCOUNTER, RouteName.PreEncounter, '/main/pre-encounter'],
        ['QUEUE', Routes.QUEUE, RouteName.Queue, '/main/queue'],
        ['RECORDING', Routes.RECORDING, RouteName.Recording, '/main/recording'],
        ['RECOVERY', Routes.RECOVERY, RouteName.Recovery, '/recovery'],
        ['ROOT', Routes.ROOT, RouteName.Root, '/'],
        ['SCENARIO_LOADER', Routes.SCENARIO_LOADER, RouteName.ScenarioLoader, '/scenario-loader'],
        ['SETTINGS', Routes.SETTINGS, RouteName.Settings, '/main/settings'],
        ['SETTINGS_PROCESSING', Routes.SETTINGS_PROCESSING, RouteName.SettingsProcessing, '/main/settings-processing'],
        ['SETTINGS_PROFILE', Routes.SETTINGS_PROFILE, RouteName.SettingsProfile, '/main/settings-profile'],
        ['SETTINGS_SECURITY', Routes.SETTINGS_SECURITY, RouteName.SettingsSecurity, '/main/settings-security'],
        ['SETTINGS_STORAGE', Routes.SETTINGS_STORAGE, RouteName.SettingsStorage, '/main/settings-storage'],
        ['SETTINGS_VOICE', Routes.SETTINGS_VOICE, RouteName.SettingsVoice, '/main/settings-voice'],
        ['SUBJECT_SEARCH', Routes.SUBJECT_SEARCH, RouteName.SubjectSearch, '/main/subject-search/:patientUuid'],
        ['UNLOCK', Routes.UNLOCK, RouteName.Unlock, '/unlock'],
        ['VOICE_HISTORY', Routes.VOICE_HISTORY, RouteName.VoiceHistory, '/main/voice-history/:patientUuid'],
    ])('%s is the %s route', (_label, route, name, pattern) => {
        expect(route).toBeInstanceOf(Route);
        expect(route.name).toBe(name);
        expect(route.pattern).toBe(pattern);
    });

    it('builds the encounter path with its parameters', () => {
        expect(Routes.ENCOUNTER.getPath({ encounterUuid: 'enc-1', focusStartMs: 134_000 })).toBe(
            '/main/encounter/enc-1?focusStartMs=134000',
        );
    });

    it('builds the encounter saved path with encoded parameters', () => {
        expect(
            Routes.ENCOUNTER_SAVED.getPath({ duration: '1:02', range: '10:00 -> 10:02' }),
        ).toBe('/main/encounter-saved?duration=1%3A02&range=10%3A00%20-%3E%2010%3A02');
    });

    it('builds the recording path with the encoded patient id', () => {
        expect(Routes.RECORDING.getPath({ autoStart: true, patientId: 'patient/1' })).toBe(
            '/main/recording?autoStart=true&patientId=patient%2F1',
        );
    });

    it('builds the voice history path with its encounter', () => {
        expect(Routes.VOICE_HISTORY.getPath({ patientUuid: 'patient-1', encounterId: 'enc-1' })).toBe(
            '/main/voice-history/patient-1?encounterId=enc-1',
        );
    });
});
