import { Route } from './Route';
import { RouteName } from './RouteName';

/** The app's route table: one named Route per destination. */
export class RoutePath {
    public static readonly ANALYSIS = new Route(RouteName.Analysis, '/main/analysis/:encounterUuid');
    public static readonly DEV_CONSOLE = new Route(RouteName.DevConsole, '/dev-console');
    public static readonly DEV_OVERLAY = new Route(RouteName.DevOverlay, '/dev-overlay');
    public static readonly ENCOUNTER = new Route(RouteName.Encounter, '/main/encounter/:encounterUuid');
    public static readonly ENCOUNTER_EXPORT = new Route(
        RouteName.EncounterExporter,
        '/main/encounter-export/:encounterUuid',
    );
    public static readonly ENCOUNTER_NOTE = new Route(RouteName.EncounterNote, '/main/encounter-note/:encounterUuid');
    public static readonly ENCOUNTER_SAVED = new Route(RouteName.EncounterSaved, '/main/encounter-saved');
    public static readonly ENCOUNTERS = new Route(RouteName.Encounters, '/main/encounters');
    public static readonly HOME = new Route(RouteName.Home, '/main');
    public static readonly IDENTIFICATION = new Route(RouteName.Identification, '/main/identify/:encounterUuid');
    public static readonly INCOMPATIBLE = new Route(RouteName.Incompatible, '/incompatible');
    public static readonly KIT_CODE = new Route(RouteName.KitCode, '/kit-code');
    public static readonly KIT_MISSING = new Route(RouteName.KitMissing, '/kit-missing');
    public static readonly KIT_NEW_PASSWORD = new Route(RouteName.KitNewPassword, '/kit-new-password');
    public static readonly MODELS = new Route(RouteName.Models, '/main/models');
    public static readonly NOTE_COMPARISON = new Route(
        RouteName.NoteComparison,
        '/main/note-comparison/:encounterUuid',
    );
    public static readonly ONBOARDING = new Route(RouteName.Onboarding, '/onboarding');
    public static readonly PATIENT = new Route(RouteName.Patient, '/main/patient/:patientUuid');
    public static readonly PATIENTS = new Route(RouteName.Patients, '/main/patients');
    public static readonly PRE_ENCOUNTER = new Route(RouteName.PreEncounter, '/main/pre-encounter');
    public static readonly QUEUE = new Route(RouteName.Queue, '/main/queue');
    public static readonly RECORDING = new Route(RouteName.Recording, '/main/recording');
    public static readonly RECOVERY = new Route(RouteName.Recovery, '/recovery');
    public static readonly ROOT = new Route(RouteName.Root, '/');
    public static readonly SCENARIO_LOADER = new Route(RouteName.ScenarioLoader, '/scenario-loader');
    public static readonly SETTINGS = new Route(RouteName.Settings, '/main/settings');
    public static readonly SETTINGS_PROCESSING = new Route(RouteName.SettingsProcessing, '/main/settings-processing');
    public static readonly SETTINGS_PROFILE = new Route(RouteName.SettingsProfile, '/main/settings-profile');
    public static readonly SETTINGS_SECURITY = new Route(RouteName.SettingsSecurity, '/main/settings-security');
    public static readonly SETTINGS_STORAGE = new Route(RouteName.SettingsStorage, '/main/settings-storage');
    public static readonly SETTINGS_VOICE = new Route(RouteName.SettingsVoice, '/main/settings-voice');
    public static readonly PATIENT_SEARCH = new Route(RouteName.PatientSearch, '/main/patient-search/:patientUuid');
    public static readonly UNLOCK = new Route(RouteName.Unlock, '/unlock');
    public static readonly VOICE_HISTORY = new Route(RouteName.VoiceHistory, '/main/voice-history/:patientUuid');
}
