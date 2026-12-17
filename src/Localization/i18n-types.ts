/**
 * i18n types (camelCase keys). Manually maintained; running `pnpm typesafe-i18n` may overwrite.
 */
import type { BaseTranslation as BaseTranslationType, LocalizedString, RequiredParams } from 'typesafe-i18n';

export type BaseTranslation = BaseTranslationType;
export type BaseLocale = 'en';

export type Locales = 'en' | 'fr';

export type Translation = RootTranslation;

export type Translations = RootTranslation;

type RootTranslation = {
    onboarding: {
        /**
         * Step {current} of {total}
         * @param {unknown} current
         * @param {unknown} total
         */
        step: RequiredParams<'current' | 'total'>;
        /** About you */
        aboutYou: string;
        /** So we can tailor the app to your practice. */
        aboutYouDesc: string;
        /** Languages */
        languages: string;
        /** Qualifications */
        qualifications: string;
        /** Search qualifications… */
        qualificationsPlaceholder: string;
        /** Experience (years) */
        experience: string;
        /** Therapy methods */
        methods: string;
        /** Search methods… */
        methodsPlaceholder: string;
        /** Continue */
        continue: string;
        /** Secure account */
        secureAccount: string;
        /** Your data is encrypted with this password. We never see it. */
        secureAccountDesc: string;
        /** Email */
        email: string;
        /** Password */
        password: string;
        /** Confirm password */
        confirmPassword: string;
        /** Back */
        back: string;
        /** Creating account… */
        creatingAccount: string;
        /** Account ready */
        accountReady: string;
        /** Save this recovery code... */
        recoveryDesc: string;
        /** Save my Recovery Kit */
        saveRecoveryKit: string;
        /** Generating… */
        recoveryKitPending: string;
        /** Copy code */
        copyCode: string;
        /** Code copied */
        codeCopied: string;
        /** I have saved this code */
        savedCodeChecked: string;
        /** Finish */
        finish: string;
        /** Voice calibration */
        voiceCalibration: string;
        /** Read this text to calibrate... */
        voiceCalibrationDesc: string;
        /** Start calibration */
        startCalibration: string;
        /** Grant microphone access */
        grantPermission: string;
        /** Microphone access is required for voice calibration. */
        permissionRequired: string;
        /** Please confirm you have saved your recovery code. */
        errorConfirmSaveCode: string;
        /** Encounter lost. Please start over. */
        errorEncounterLost: string;
        /** Account creation failed. */
        errorAccountCreation: string;
        /** Voice calibration failed. */
        errorVoiceCalibration: string;
        /** We did not hear anything. Check that the microphone is not muted and speak up. */
        errorVoiceCalibrationSilent: string;
        /** The sound clips. Move a bit away from the microphone and speak more softly. */
        errorVoiceCalibrationSaturated: string;
        /** Not enough speech. Speak naturally for the whole duration. */
        errorVoiceCalibrationSpeechTooShort: string;
        /** The voice profile could not be established. Try again in a quieter place. */
        errorVoiceCalibrationDegenerate: string;
        /** Microphone permission was denied. */
        errorPermissionDenied: string;
        /** Recording in progress... */
        voiceRecording: string;
        /** Recording from a distance... step back about 2 m and keep talking */
        voiceRecordingFar: string;
        /** Now step away from the mic — about 2 m — then tap to record again */
        voiceMoveAwayNow: string;
        /** Generating voice profile... */
        voiceProcessing: string;
        /** Failed to save account. */
        errorSaveAccount: string;
        /** No recovery code available. */
        errorNoRecoveryCode: string;
        /** Bluetooth audio is connected — the microphone may be routed to your headset. */
        microphoneBluetoothWarning: string;
    };
    recoveryKit: {
        /** Generating PDF… */
        generatingPdf: string;
        /** Recovery kit saved */
        saved: string;
        /** Your kit has been generated and shared. */
        savedMessage: string;
        /** Failed to generate or share recovery kit. */
        errorGeneric: string;
    };
    error: {
        /** Error */
        title: string;
    };
    device: {
        /** Device not supported */
        notSupported: string;
        /** Tiro Scribe requires a compatible device... */
        notSupportedMessage: string;
        /** iOS: 12.0+, 3.5GB+ RAM... */
        notSupportedHint: string;
    };
    settings: {
        /** Profile */
        profile: string;
        /** Therapist Profile */
        therapistProfile: string;
        /** Manage your profile information */
        therapistProfileDesc: string;
        /** Privacy & Security */
        privacySecurity: string;
        /** Privacy Settings */
        privacySettings: string;
        /** Configure data protection */
        privacySettingsDesc: string;
        /** Preferences */
        preferences: string;
        /** Notifications */
        notifications: string;
        /** Enable push notifications */
        notificationsDesc: string;
        /** Dark Mode */
        darkMode: string;
        /** Use dark theme */
        darkModeDesc: string;
        /** About */
        about: string;
        /** Version */
        version: string;
    };
    home: {
        /** Initializing inference engine… */
        initializingAi: string;
        /** Processing will be delayed until artifacts are ready. */
        processingDelayed: string;
        /** Installer incomplete */
        setupBannerTitle: string;
        /** Transcription unavailable */
        setupBannerSubtitle: string;
        /** Installer */
        setupButton: string;
        /** Dismiss */
        dismissButton: string;
        /** Important: Large Files Download */
        modalTitle: string;
        /** Unable to verify Wi-Fi */
        unableToVerifyTitle: string;
        /** The app needs to download approximately {downloadSizeMB} MB of AI models to work offline. */
        modalDownloadDescription: RequiredParams<'downloadSizeMB'>;
        /** This includes models for transcription and voice activity detection. */
        modalModelsDescription: string;
        /** Wi-Fi connection required to download models */
        wifiRequired: string;
        /** Could not confirm that you are on Wi-Fi. Downloading may use mobile data. */
        unknownConnectionWarning: string;
        /** Open Wi-Fi Settings */
        openWifiSettings: string;
        /** Download on cellular */
        downloadAnyway: string;
        /** Continue anyway */
        continueAnyway: string;
        /** Remind Me Later */
        remindMeLater: string;
    };
    transcript: {
        /** Transcript */
        title: string;
    };
    patients: {
        /** Search subjects... */
        searchPlaceholder: string;
        /** Last encounter: */
        lastEncounter: string;
    };
    recordButton: {
        /** Record */
        record: string;
        /** Stop */
        stop: string;
    };
    activity: {
        /** Loading… */
        loading: string;
        /** Starting… */
        starting: string;
        /** Done */
        done: string;
        /** Warning */
        warning: string;
        /** An error occurred */
        error: string;
    };
    status: {
        /** Ready */
        readyTitle: string;
        /** No pending tasks. */
        readySubtitle: string;
    };
    download: {
        /** Downloading {capability}… */
        downloading: RequiredParams<'capability'>;
        /** Downloading… {percentage}% */
        downloadingProgress: RequiredParams<'percentage'>;
        /** Downloading speaker identification model… */
        speakerModel: string;
        /** Downloading speaker identification model… {percentage}% */
        speakerModelProgress: RequiredParams<'percentage'>;
        /** Speaker model downloaded successfully */
        speakerModelSuccess: string;
        /** Failed to download speaker model */
        speakerModelError: string;
        /** Connect to Wi-Fi to download the model */
        wifiRequired: string;
        /** No internet connection. The download resumes when you are back online */
        offline: string;
    };
    ui: {
        /** Interface language */
        language: string;
        /** Practice languages */
        practiceLanguages: string;
    };
    shell: {
        /** Encounters */
        tabEncounters: string;
        /** Subjects */
        tabPatients: string;
        /** Settings */
        tabSettings: string;
        /** Back */
        back: string;
        /** Close */
        close: string;
        /** More actions */
        more: string;
        /** Export */
        export: string;
        /** Search in text */
        search: string;
        /** encrypted */
        encrypted: string;
    };
    launch: {
        /** Opening the encrypted vault… */
        opening: string;
        /** Takes notes. Never interprets. */
        tagline: string;
        /** Loading */
        loading: string;
    };
    unlock: {
        /** Tiro is locked */
        title: string;
        /** Your encounters stay encrypted until you unlock. */
        subtitle: string;
        /** Unlock with biometrics */
        faceId: string;
        /** Use the master password */
        password: string;
    };
    unlockVault: {
        /** Master password */
        masterPassword: string;
        /** Unlock */
        submit: string;
        /** Wrong master password. */
        errorWrongPassword: string;
        /** This device cannot read its security keyfile. */
        errorKeyfile: string;
        /** The vault could not be opened. Your encounters stay encrypted and nothing was changed. */
        errorVaultUnavailable: string;
        /** Unlock with biometrics */
        unlockWithBiometry: string;
        /** Authenticate to unlock Tiro Scribe */
        biometryPrompt: string;
        /** Cancel */
        biometryCancel: string;
        /** Biometric unlock is unavailable. Enter your master password. */
        errorBiometryUnavailable: string;
        /** Still failing? Reset the vault… */
        openVaultRecovery: string;
    };
    vaultRecovery: {
        /** Vault setup incomplete */
        title: string;
        /** The encrypted vault was found, but its setup never finished — likely an interrupted first launch. Resetting deletes the unfinished local data and restarts setup from the beginning. */
        message: string;
        /** Reset and start setup */
        reset: string;
        /** The reset failed. Try again. */
        errorReset: string;
        /** Resetting permanently deletes the unfinished local data of this vault. */
        confirmBody: string;
        /** Erase permanently */
        confirmErase: string;
        /** Cancel */
        confirmCancel: string;
    };
    vaultInaccessible: {
        /** Vault temporarily inaccessible */
        title: string;
        /** The phone's secure keychain is not available yet — this happens right after a restart, before the first unlock. Your sessions stay safe; Tiro will retry. */
        message: string;
        /** Try again */
        retry: string;
    };
    incompatible: {
        /** This phone cannot run Tiro */
        title: string;
        /** Transcription runs entirely on the device. It needs a recent phone. */
        subtitle: string;
        /** Requirement */
        requirement: string;
        /** This phone */
        yours: string;
        /** Recommended phones */
        recommended: string;
        /** Recommended devices: {devices}. */
        recommendedList: RequiredParams<'devices'>;
        /** Learn more */
        learnMore: string;
    };
    welcome: {
        /** Your encounters, transcribed without leaving your phone */
        title: string;
        /** Nothing leaves the phone */
        promiseLocalTitle: string;
        /** Recording, transcription and storage happen here, encrypted. */
        promiseLocalBody: string;
        /** Transcribed later */
        promiseLaterTitle: string;
        /** Record now; Tiro transcribes while the phone charges. */
        promiseLaterBody: string;
        /** No audio is kept */
        promiseAudioTitle: string;
        /** Encrypted audio is destroyed as soon as it is transcribed. */
        promiseAudioBody: string;
        /** Get started */
        start: string;
        /** I have a recovery kit */
        restore: string;
    };
    restoreVault: {
        /** Restore your vault */
        title: string;
        /** Enter the recovery code from your kit and choose a new master password. */
        subtitle: string;
        /** Recovery code */
        codeLabel: string;
        /** New master password */
        passwordLabel: string;
        /** Confirm the new password */
        confirmLabel: string;
        /** Restore my vault */
        submit: string;
        /** Back */
        back: string;
        /** No vault found on this device. */
        errorNoVault: string;
        /** This recovery code does not match the vault on this device. */
        errorInvalidCode: string;
        /** Failed to restore the vault. */
        errorGeneric: string;
    };
    vault: {
        /** Step {current} · Your vault */
        step: RequiredParams<'current'>;
        /** Step {current} of {total} */
        progress: RequiredParams<'current' | 'total'>;
        /** Create your vault */
        title: string;
        /** Used to secure, back up and restore your encounters. Stays on this phone. */
        subtitle: string;
        /** Encounter languages */
        languages: string;
        /** Other… */
        other: string;
        /** Email */
        email: string;
        /** Master password */
        password: string;
        /** Confirmation */
        confirm: string;
        /** Strong · add a word to make it very strong */
        strong: string;
        /** Nobody can reset this password. Without it or your kit, the data is lost. */
        warning: string;
        /** Create my vault */
        create: string;
        /** Too weak */
        strength0: string;
        /** Weak · add a few words */
        strength1: string;
        /** Medium · add a word to make it strong */
        strength2: string;
        /** Strong */
        strength3: string;
        /** Creating the vault… */
        creating: string;
    };
    kitStep: {
        /** Step {current} · Backup */
        step: RequiredParams<'current'>;
        /** Keep your recovery kit */
        title: string;
        /** The only way back in if you forget your master password. */
        subtitle: string;
        /** Print */
        print: string;
        /** Copy */
        copy: string;
        /** I stored it somewhere safe */
        stored: string;
        /** Enable biometric unlock */
        enableBiometry: string;
        /** Biometric unlock could not be enabled. Continue without it or try again. */
        errorEnableBiometry: string;
        /** Continue */
        continue: string;
        /** Copied */
        copied: string;
        /** Save as PDF */
        share: string;
        /** Recovery code */
        codeLabel: string;
    };
    models: {
        /** Step {current} · On-device intelligence */
        step: RequiredParams<'current'>;
        /** Installing the models */
        title: string;
        /** Downloaded once. Afterwards everything works offline. */
        subtitle: string;
        /** Transcription */
        transcription: string;
        /** Voices and speakers */
        voice: string;
        /** Mini summary */
        summary: string;
        /** On Wi-Fi */
        wifi: string;
        /** Enter Tiro */
        enter: string;
        /** Ready */
        ready: string;
        /** Waiting */
        waiting: string;
        /** You can already record: the download continues in the background. */
        background: string;
    };
    backgroundExecution: {
        /** {count} encounters remaining */
        remainingEncounters: RequiredParams<'count'>;
        /** Track transcription in the background */
        permissionTitle: string;
        /** Tiro Scribe shows a discreet notification while transcribing a session in the background. No clinical data is ever displayed. */
        permissionBody: string;
        /** Allow notifications */
        permissionAllow: string;
        /** Later */
        permissionLater: string;
    };
    homeScreen: {
        /** Encounters */
        title: string;
        /** On the device */
        onDevice: string;
        /** Start an encounter */
        start: string;
        /** Microphone ready · transcribed later, while charging */
        startDetail: string;
        /** To transcribe */
        toTranscribe: string;
        /** See all */
        seeAll: string;
        /** Running · {percent}% */
        running: RequiredParams<'percent'>;
        /** {count} waiting */
        waiting: RequiredParams<'count'>;
        /** At next charge */
        nextCharge: string;
        /** Recent */
        recent: string;
        recentDateFormat: string;
        /** Your encounters will appear here once recorded. */
        empty: string;
        /** Models are not installed */
        setupTitle: string;
        /** Transcription is unavailable until then. */
        setupBody: string;
        /** Install */
        setupAction: string;
        /** Your first encounter */
        emptyTitle: string;
        /** Encounters will appear here. Here is how it goes: */
        emptyBody: string;
        /** Record */
        emptyRecordTitle: string;
        /** Place the phone between you, then forget it. */
        emptyRecordBody: string;
        /** Plug in at night */
        emptyChargeTitle: string;
        /** Tiro transcribes while charging, then destroys the audio. */
        emptyChargeBody: string;
        /** Read it back */
        emptyReadTitle: string;
        /** Transcript, your notes and a mini summary on demand. */
        emptyReadBody: string;
        /** {count} out of habit */
        outOfHabit: RequiredParams<'count'>;
        /** {size} GB free */
        freeSpace: RequiredParams<'size'>;
    };
    preEncounter: {
        /** Ready to record */
        title: string;
        /** With whom? */
        who: string;
        /** Recognise by voice */
        auto: string;
        /** Choose the subject */
        manual: string;
        /** Tiro identifies the subject during analysis. You confirm if the voice is new. */
        autoHint: string;
        /** Change */
        change: string;
        /** Last time: */
        lastTime: string;
        /** Do not disturb */
        doNotDisturb: string;
        /** Silences calls and notifications */
        doNotDisturbDetail: string;
        /** Start recording */
        start: string;
        /** Place the phone between you. Encrypted, nothing leaves. */
        footnote: string;
    };
    recording: {
        /** Encrypted recording */
        badge: string;
        /** since {time} */
        since: RequiredParams<'time'>;
        /** You can turn the phone over. Recording continues with the screen off. */
        hint: string;
        /** Pause */
        pause: string;
        /** Resume */
        resume: string;
        /** Slide to end */
        slide: string;
    };
    encounterSaved: {
        /** Encounter saved */
        badge: string;
        /** Encrypted on this phone. Transcribed at next charge, then the audio is destroyed. */
        body: string;
        /** Plug in tonight · about {minutes} min of transcription */
        charge: RequiredParams<'minutes'>;
        /** Plug in tonight to start the transcription */
        chargeShort: string;
        /** Back to encounters */
        back: string;
    };
    queue: {
        /** To transcribe */
        title: string;
        /** Charging · transcription active */
        charging: string;
        /** About {minutes} min for {count} encounters */
        remaining: RequiredParams<'count' | 'minutes'>;
        /** Decrypt */
        decrypt: string;
        /** Voice */
        voice: string;
        /** Text */
        text: string;
        /** Speakers */
        speakers: string;
        /** Resumes where it stopped if the app closes */
        resumes: string;
        /** {stage} · {percent}% · resumes where it stopped if the app closes */
        runningDetail: RequiredParams<'percent' | 'stage'>;
        /** Next */
        next: string;
        /** pending */
        pending: string;
        /** Failed pass · retrying automatically */
        retryWait: string;
        /** Interrupted at {percent}% */
        interrupted: RequiredParams<'percent'>;
        /** Resume */
        resume: string;
        /** Encrypted audio is destroyed as soon as transcription ends. No copy remains. */
        destroyed: string;
    };
    encounter: {
        /** Encounter {rank} */
        nth: RequiredParams<'rank'>;
        /** {duration} · transcribed on the device · audio destroyed */
        meta: RequiredParams<'duration'>;
        /** Mini summary */
        summary: string;
        /** Written on the device, on demand */
        summaryDetail: string;
        /** Generate */
        generate: string;
        /** Subject */
        patient: string;
        /** You */
        you: string;
        /** {days} days after the previous one */
        sinceLast: RequiredParams<'days'>;
        /** Time */
        time: string;
        /** Duration */
        duration: string;
        /** by voice */
        recognised: string;
        /** Analysis done · audio destroyed */
        analysisDone: string;
        /** Details */
        details: string;
        /** Your encounter notes */
        notes: string;
        /** Edit */
        edit: string;
        /** Read the transcript */
        read: string;
        /** {lines} lines · 2 speakers */
        readDetail: RequiredParams<'lines'>;
    };
    analysis: {
        /** Analysis */
        title: string;
        /** Encounter */
        back: string;
        /** Decryption */
        decrypt: string;
        /** In memory, never on disk */
        decryptDetail: string;
        /** Transcription */
        transcription: string;
        /** Speakers */
        speakers: string;
        /** You and one other voice */
        speakersDetail: string;
        /** Audio destroyed */
        destroyed: string;
        /** No sound of the encounter remains */
        destroyedDetail: string;
        /** Subject recognition */
        recognition: string;
        /** Your confirmation is needed */
        recognitionAsk: string;
        /** Mini summary */
        summary: string;
        /** On demand, from the encounter */
        summaryDetail: string;
        /** This voice matches no subject */
        unknownTitle: string;
        /** The closest is {name}, without certainty. Who is it? */
        unknownBody: RequiredParams<'name'>;
        /** New subject */
        newPatient: string;
        /** It is {name} */
        itIs: RequiredParams<'name'>;
        /** Other subject… */
        other: string;
        /** Recognition compares the voice print, never the content. You can correct it later from the encounter. */
        footnote: string;
    };
    exportSheet: {
        /** Export the encounter */
        title: string;
        /** Format */
        format: string;
        /** PDF */
        pdf: string;
        /** Text */
        text: string;
        /** Content */
        content: string;
        /** Full transcript */
        transcript: string;
        /** Mini summary */
        summary: string;
        /** Encounter notes */
        notes: string;
        /** Mask proper names */
        maskNames: string;
        /** People and places replaced by [NAME], [PLACE] */
        maskNamesDetail: string;
        /** Share… */
        share: string;
        /** The file is created on the device, then handed to the app you choose. */
        footnote: string;
    };
    patientList: {
        /** Subjects */
        title: string;
        /** Recognised by voice · no name stored */
        subtitle: string;
        /** Search a subject */
        search: string;
        /** By last encounter */
        byLast: string;
        /** Sort */
        sort: string;
        /** Subjects appear after their first analysed encounter. */
        empty: string;
        /**
         * Subject {number}
         * @param {unknown} number
         */
        pseudonym: RequiredParams<'number'>;
        /** 1 encounter */
        encounterOne: string;
        /**
         * {nb} encounters
         * @param {unknown} nb
         */
        encounterMany: RequiredParams<'nb'>;
        /** Analysing */
        analysing: string;
        /** MMM D */
        dateFormat: string;
    };
    patientSheet: {
        /** Recognised by voice · {count} encounters */
        recognised: RequiredParams<'count'>;
        /** First encounter */
        firstEncounter: string;
        /** Average rhythm */
        rhythm: string;
        /** Total time */
        total: string;
        /** Average length */
        average: string;
        /** Last encounter */
        last: string;
        /** Open the encounter */
        open: string;
        /** Your note: {note} */
        yourNote: RequiredParams<'note'>;
        /** Previous encounters */
        previous: string;
        /** MMMM D, YYYY */
        dateFormat: string;
    };
    settingsHome: {
        /** Settings */
        title: string;
        /** Your profile */
        profile: string;
        /** Security */
        security: string;
        /** Models and storage */
        storage: string;
        /** Processing */
        processing: string;
        /** Recalibrate my voice */
        voice: string;
        /** About */
        about: string;
        /** Master password */
        securityPassword: string;
        /** Master password and biometrics */
        securityPasswordAndBiometry: string;
        /**
         * {size} MB
         * @param {unknown} size
         */
        sizeMegabytes: RequiredParams<'size'>;
        /**
         * {size} GB
         * @param {unknown} size
         */
        sizeGigabytes: RequiredParams<'size'>;
        /** Tiro {version} · free, serverless. Nothing you record leaves this phone. */
        footer: RequiredParams<'version'>;
    };
    voicePage: {
        /** Record a few seconds of your voice: Tiro updates the voice print that tells your voice apart from your patients'. */
        detail: string;
        /** Voice recalibrated. Upcoming encounters will use the new print. */
        done: string;
    };
    profilePage: {
        /** Your profile */
        title: string;
        /** Transcription */
        transcription: string;
        /** Encounter languages */
        languages: string;
        /** Account */
        account: string;
        /** Email */
        email: string;
        /** Used to secure and restore your vault. Stays on this phone. */
        footnote: string;
    };
    securityPage: {
        /** App access */
        access: string;
        /** Biometric unlock on open */
        faceId: string;
        /** Auto-lock */
        autoLock: string;
        /** Encrypted vault */
        vault: string;
        /** Change master password */
        changePassword: string;
        /** Biometric unlock could not be changed. Your master password still works. */
        errorBiometry: string;
        /** Recovery kit */
        kit: string;
        /** Saved */
        kitSaved: string;
        /** Audio and transcripts are encrypted with AES-256 using a key kept in the phone secure chip. */
        footnote: string;
    };
    storagePage: {
        /** used by Tiro */
        used: string;
        /** Models */
        models: string;
        /** Encounters to transcribe (encrypted audio) */
        pending: string;
        /** Transcripts */
        transcripts: string;
        /** Installed models */
        installed: string;
        /** Transcription language */
        language: string;
        /** Transcription */
        transcription: string;
        /** Mini summary */
        summary: string;
        /** Voices and speakers */
        voice: string;
    };
    processingPage: {
        /** When to transcribe */
        when: string;
        /** While charging only */
        charging: string;
        /** Recommended · no battery impact */
        chargingDetail: string;
        /** While charging, at night */
        night: string;
        /** Between 10 pm and 7 am */
        nightDetail: string;
        /** As soon as possible */
        asap: string;
        /** May slow down and heat the phone */
        asapDetail: string;
        /** After transcription */
        after: string;
        /** Prepare the mini summary */
        prepare: string;
        /** Otherwise generated on demand */
        prepareDetail: string;
        /** Notify when ready */
        notify: string;
        /** Notification without encounter content */
        notifyDetail: string;
        /** In every case, encrypted audio is destroyed as soon as transcription ends. */
        footnote: string;
    };
    languageName: {
        /** French */
        fr: string;
        /** English */
        en: string;
        /** German */
        de: string;
        /** Spanish */
        es: string;
        /** Italian */
        it: string;
    };
    voiceStep: {
        /** Step {current} · Your voice */
        step: RequiredParams<'current'>;
        /** Read this text aloud */
        title: string;
        /** Tiro will tell your voice apart from your patients'. */
        subtitle: string;
        /** The North Wind and the Sun were disputing which was the stronger, when a traveller came along wrapped in a warm cloak. */
        passage: string;
        /** Your voice print never leaves this phone */
        footnote: string;
    };
    encounterScreen: {
        /** Subject */
        defaultPatientName: string;
        /**
         * {nb} min
         *
         * @param {unknown} nb
         */
        durationMinutes: RequiredParams<'nb'>;
        /** Temps de parole */
        talkSection: string;
        /**
         * {nb} tours
         *
         * @param {unknown} nb
         */
        talkTurns: RequiredParams<'nb'>;
        /**
         * {percent} % du temps de parole
         *
         * @param {unknown} percent
         */
        talkShare: RequiredParams<'percent'>;
        /** dddd D MMM · HH:mm (a dayjs format template) */
        titleFormat: string;
        /** View */
        tabsLabel: string;
        /** Transcript */
        tabTranscript: string;
        /** Voice */
        tabVoice: string;
        /** Summary */
        tabSummary: string;
        /** The clinical summary is not available yet. */
        summaryEmpty: string;
        /** Generate the summary now */
        summaryGenerate: string;
        /** Summary in progress — {count} blocks processed */
        summaryInProgress: RequiredParams<'count'>;
        /** Timing cues: response delay, silences over 2 s, overlaps, and pace when it leaves the encounter range. */
        timingNote: string;
        /** transcribed on device · audio destroyed */
        processedOnDevice: string;
        recoveredRecordingNotice: string;
        noSpeechDetected: string;
        /** response after {seconds} s */
        responseDelay: RequiredParams<'seconds'>;
        /** silence {seconds} s */
        silence: RequiredParams<'seconds'>;
        /** talks over you · {seconds} s */
        overlap: RequiredParams<'seconds'>;
        /** {seconds} s */
        pauseShort: RequiredParams<'seconds'>;
        /** Pause of {seconds} seconds */
        pauseLong: RequiredParams<'seconds'>;
        /** fast pace · {rate} words/min */
        paceFast: RequiredParams<'rate'>;
        /** slow pace · {rate} words/min */
        paceSlow: RequiredParams<'rate'>;
    };
    voiceTab: {
        /** 1 voice change */
        bannerOne: string;
        /** {count} voice changes */
        bannerMany: RequiredParams<'count'>;
        /** Compared with their usual encounters */
        headlineContext: string;
        /** and 1 other change */
        headlineMoreOne: string;
        /** and {count} other changes */
        headlineMoreMany: RequiredParams<'count'>;
        /** Everything else looks as usual. */
        restUsual: string;
        /** What changes */
        changesSection: string;
        /** As usual */
        usualSection: string;
        /** this encounter */
        sinceOne: string;
        /** {count} encounters */
        sinceMany: RequiredParams<'count'>;
        /** Usually {usual} {unit}, today {value} {unit} */
        figureLabel: RequiredParams<'unit' | 'usual' | 'value'>;
        /** {level} gap, on a slight, clear, strong scale */
        levelLabel: RequiredParams<'level'>;
        /** slight */
        levelSlight: string;
        /** clear */
        levelClear: string;
        /** strong */
        levelStrong: string;
        /** Figures: their usual value → today. The gap is judged against their own variation over their last {count} well-recorded encounters. Voice landmarks, not an interpretation. */
        footnote: RequiredParams<'count'>;
        /** Pitch of the voice */
        aspectPitch: string;
        /** Speech rate */
        aspectPace: string;
        /** Pauses */
        aspectPauses: string;
        /** Voice volume */
        aspectVolume: string;
        /** Rhythm of the exchanges */
        aspectExchange: string;
        /** The voice analysis is not available yet. */
        unavailableTitle: string;
        /** It shows once the encounter is processed on the device. */
        unavailableBody: string;
        /** Analysis in progress */
        processingTitle: string;
        /** Tiro is still measuring this encounter’s voice. It will appear here as soon as the analysis finishes. */
        processingBody: string;
        /** Their voice matches their usual encounters. */
        stableTitle: string;
        /** Their usual voice is still being learned. */
        buildingTitle: string;
        /** {missing} more encounters before telling what changes. */
        buildingBody: RequiredParams<'missing'>;
        /** {current} of {total} encounters */
        buildingProgress: RequiredParams<'current' | 'total'>;
        /** This encounter is not compared. */
        notComparableTitle: string;
        /** Comparing it could suggest a change that is not one. It does not join their habit. */
        notComparableBody: string;
        /** Not enough speech from the subject */
        issueNotEnoughSpeech: string;
        /** Too much background noise */
        issueNoisyRoom: string;
        /** A different device than usual */
        issueOtherDevice: string;
        /** Voice */
        detailBack: string;
        /** Today {value} {unit}, usually around {usual} {unit}. */
        detailToday: RequiredParams<'unit' | 'usual' | 'value'>;
        /** Their last encounters */
        recentTitle: string;
        /** {count} of the last {total} encounters out of their habit */
        recentLabel: RequiredParams<'count' | 'total'>;
        /** Out of their habit in this encounter. */
        recentSinceOne: string;
        /** Out of their habit for {count} encounters. */
        recentSinceMany: RequiredParams<'count'>;
        /** What is counted */
        definitionTitle: string;
        /** Technical details */
        technicalTitle: string;
        /** Today’s measure */
        technicalValue: string;
        /** Their habit */
        technicalHabit: string;
        /** Gap to the median */
        technicalGap: string;
        /** {amount} × their typical variation */
        technicalGapValue: RequiredParams<'amount'>;
        /** Reference encounters */
        technicalReference: string;
        /** Subject speech */
        technicalSpoken: string;
        /** Excluded turns */
        technicalExcluded: string;
        /** {minutes} min */
        minutes: RequiredParams<'minutes'>;
        /** {low} – {high} {unit} */
        range: RequiredParams<'high' | 'low' | 'unit'>;
        /** A voice landmark, not a diagnosis. */
        disclaimer: string;
        /** Hz */
        unitHertz: string;
        /** semitones */
        unitSemitones: string;
        /** syll./s */
        unitSyllablesPerSecond: string;
        /** /min */
        unitPerMinute: string;
        /** % */
        unitPercent: string;
        /** s */
        unitSeconds: string;
        /** dB */
        unitDecibels: string;
        /** Higher voice */
        titleMedianPitchUp: string;
        /** Lower voice */
        titleMedianPitchDown: string;
        /** More varied intonation */
        titlePitchVariabilityUp: string;
        /** Less varied intonation */
        titlePitchVariabilityDown: string;
        /** Wider pitch range */
        titlePitchRangeUp: string;
        /** Narrower pitch range */
        titlePitchRangeDown: string;
        /** Faster speech */
        titleArticulationRateUp: string;
        /** Slower speech */
        titleArticulationRateDown: string;
        /** More long pauses */
        titleLongPausesUp: string;
        /** Fewer long pauses */
        titleLongPausesDown: string;
        /** More silence in their speech */
        titlePauseRatioUp: string;
        /** Less silence in their speech */
        titlePauseRatioDown: string;
        /** Longer pauses */
        titleMedianPauseDurationUp: string;
        /** Shorter pauses */
        titleMedianPauseDurationDown: string;
        /** Louder voice */
        titleRelativeIntensityUp: string;
        /** Softer voice */
        titleRelativeIntensityDown: string;
        /** More variable volume */
        titleIntensityVariabilityUp: string;
        /** Steadier volume */
        titleIntensityVariabilityDown: string;
        /** Longer response delay */
        titleResponseDelayUp: string;
        /** Shorter response delay */
        titleResponseDelayDown: string;
        /** Talks more */
        titleTalkTimeUp: string;
        /** Talks less */
        titleTalkTimeDown: string;
        /** Longer turns */
        titleTurnLengthUp: string;
        /** Shorter turns */
        titleTurnLengthDown: string;
        /** The usual pitch of their voice while speaking. */
        definitionMedianPitch: string;
        /** How much the pitch of their voice varies across their sentences. */
        definitionPitchVariability: string;
        /** The span between their lowest and highest notes, extremes left out. */
        definitionPitchRange: string;
        /** Their speaking speed, pauses left out. */
        definitionArticulationRate: string;
        /** A silence of more than 2 seconds in the middle of their speech, counted per minute of speech. Silences between two speakers do not count. */
        definitionLongPauses: string;
        /** The share of silence within their turns. */
        definitionPauseRatio: string;
        /** The typical length of their pauses in the middle of their speech. */
        definitionMedianPauseDuration: string;
        /** The volume of their voice compared with yours, in the same encounter. */
        definitionRelativeIntensity: string;
        /** How much the volume of their voice varies. */
        definitionIntensityVariability: string;
        /** The time before answering, once you stop speaking. */
        definitionResponseDelay: string;
        /** The share of the encounter the subject is speaking. */
        definitionTalkTime: string;
        /** The typical length of one of their turns. */
        definitionTurnLength: string;
        /** See this encounter’s figures */
        measuresShow: string;
        /** Hide the figures */
        measuresHide: string;
        /** Values measured today, not compared with their other encounters. */
        measuresNote: string;
        /** Median pitch */
        nameMedianPitch: string;
        /** Pitch variation */
        namePitchVariability: string;
        /** Pitch range */
        namePitchRange: string;
        /** Articulation rate */
        nameArticulationRate: string;
        /** Long pauses */
        nameLongPauses: string;
        /** Share of silence */
        namePauseRatio: string;
        /** Pause length */
        nameMedianPauseDuration: string;
        /** Volume compared with yours */
        nameRelativeIntensity: string;
        /** Volume variation */
        nameIntensityVariability: string;
        /** Response delay */
        nameResponseDelay: string;
        /** Talk time */
        nameTalkTime: string;
        /** Turn length */
        nameTurnLength: string;
        /** Over the encounter */
        curvesSection: string;
        /** Pitch, minute by minute */
        curvePitch: string;
        /** Articulation rate, per 5 min */
        curvePace: string;
        /** Voice volume, minute by minute */
        curveVolume: string;
        /** med. {value} {unit} */
        curveMedian: RequiredParams<'unit' | 'value'>;
        /** relative */
        curveRelative: string;
        /** Grey band: their habit. */
        curveBand: string;
        /** 0 min */
        axisStart: string;
        /** {minutes} min */
        axisMinutes: RequiredParams<'minutes'>;
    };
};

export type TranslationFunctions = {
    onboarding: {
        /** Step {current} of {total} */
        step: (arg: { current: unknown; total: unknown }) => LocalizedString;
        /** About you */
        aboutYou: () => LocalizedString;
        /** So we can tailor the app to your practice. */
        aboutYouDesc: () => LocalizedString;
        /** Languages */
        languages: () => LocalizedString;
        /** Qualifications */
        qualifications: () => LocalizedString;
        /** Search qualifications… */
        qualificationsPlaceholder: () => LocalizedString;
        /** Experience (years) */
        experience: () => LocalizedString;
        /** Therapy methods */
        methods: () => LocalizedString;
        /** Search methods… */
        methodsPlaceholder: () => LocalizedString;
        /** Continue */
        continue: () => LocalizedString;
        /** Secure account */
        secureAccount: () => LocalizedString;
        /** Your data is encrypted with this password. We never see it. */
        secureAccountDesc: () => LocalizedString;
        /** Email */
        email: () => LocalizedString;
        /** Password */
        password: () => LocalizedString;
        /** Confirm password */
        confirmPassword: () => LocalizedString;
        /** Back */
        back: () => LocalizedString;
        /** Creating account… */
        creatingAccount: () => LocalizedString;
        /** Account ready */
        accountReady: () => LocalizedString;
        /** Save this recovery code... */
        recoveryDesc: () => LocalizedString;
        /** Save my Recovery Kit */
        saveRecoveryKit: () => LocalizedString;
        /** Generating… */
        recoveryKitPending: () => LocalizedString;
        /** Copy code */
        copyCode: () => LocalizedString;
        /** Code copied */
        codeCopied: () => LocalizedString;
        /** I have saved this code */
        savedCodeChecked: () => LocalizedString;
        /** Finish */
        finish: () => LocalizedString;
        /** Voice calibration */
        voiceCalibration: () => LocalizedString;
        /** Read this text to calibrate... */
        voiceCalibrationDesc: () => LocalizedString;
        /** Start calibration */
        startCalibration: () => LocalizedString;
        /** Grant microphone access */
        grantPermission: () => LocalizedString;
        /** Microphone access is required for voice calibration. */
        permissionRequired: () => LocalizedString;
        /** Please confirm you have saved your recovery code. */
        errorConfirmSaveCode: () => LocalizedString;
        /** Encounter lost. Please start over. */
        errorEncounterLost: () => LocalizedString;
        /** Account creation failed. */
        errorAccountCreation: () => LocalizedString;
        /** Voice calibration failed. */
        errorVoiceCalibration: () => LocalizedString;
        /** We did not hear anything. Check that the microphone is not muted and speak up. */
        errorVoiceCalibrationSilent: () => LocalizedString;
        /** The sound clips. Move a bit away from the microphone and speak more softly. */
        errorVoiceCalibrationSaturated: () => LocalizedString;
        /** Not enough speech. Speak naturally for the whole duration. */
        errorVoiceCalibrationSpeechTooShort: () => LocalizedString;
        /** The voice profile could not be established. Try again in a quieter place. */
        errorVoiceCalibrationDegenerate: () => LocalizedString;
        /** Microphone permission was denied. */
        errorPermissionDenied: () => LocalizedString;
        /** Recording in progress. */
        voiceRecording: () => LocalizedString;
        /** Recording from a distance. */
        voiceRecordingFar: () => LocalizedString;
        /** Now step away from the mic — about 2 m — then tap to record again. */
        voiceMoveAwayNow: () => LocalizedString;
        /** Generating voice profile. */
        voiceProcessing: () => LocalizedString;
        /** Failed to save account. */
        errorSaveAccount: () => LocalizedString;
        /** No recovery code available. */
        errorNoRecoveryCode: () => LocalizedString;
        /** Bluetooth audio is connected — the microphone may be routed to your headset. */
        microphoneBluetoothWarning: () => LocalizedString;
    };
    recoveryKit: {
        /** Generating PDF… */
        generatingPdf: () => LocalizedString;
        /** Recovery kit saved */
        saved: () => LocalizedString;
        /** Your kit has been generated and shared. */
        savedMessage: () => LocalizedString;
        /** Failed to generate or share recovery kit. */
        errorGeneric: () => LocalizedString;
    };
    error: {
        /** Error */
        title: () => LocalizedString;
    };
    device: {
        /** Device not supported */
        notSupported: () => LocalizedString;
        /** Tiro Scribe requires a compatible device... */
        notSupportedMessage: () => LocalizedString;
        /** iOS: 12.0+, 3.5GB+ RAM... */
        notSupportedHint: () => LocalizedString;
    };
    settings: {
        /** Profile */
        profile: () => LocalizedString;
        /** Therapist Profile */
        therapistProfile: () => LocalizedString;
        /** Manage your profile information */
        therapistProfileDesc: () => LocalizedString;
        /** Privacy & Security */
        privacySecurity: () => LocalizedString;
        /** Privacy Settings */
        privacySettings: () => LocalizedString;
        /** Configure data protection */
        privacySettingsDesc: () => LocalizedString;
        /** Preferences */
        preferences: () => LocalizedString;
        /** Notifications */
        notifications: () => LocalizedString;
        /** Enable push notifications */
        notificationsDesc: () => LocalizedString;
        /** Dark Mode */
        darkMode: () => LocalizedString;
        /** Use dark theme */
        darkModeDesc: () => LocalizedString;
        /** About */
        about: () => LocalizedString;
        /** Version */
        version: () => LocalizedString;
    };
    home: {
        /** Initializing inference engine… */
        initializingAi: () => LocalizedString;
        /** Processing will be delayed until artifacts are ready. */
        processingDelayed: () => LocalizedString;
        /** Installer incomplete */
        setupBannerTitle: () => LocalizedString;
        /** Transcription unavailable */
        setupBannerSubtitle: () => LocalizedString;
        /** Installer */
        setupButton: () => LocalizedString;
        /** Dismiss */
        dismissButton: () => LocalizedString;
        /** Important: Large Files Download */
        modalTitle: () => LocalizedString;
        /** Unable to verify Wi-Fi */
        unableToVerifyTitle: () => LocalizedString;
        /** The app needs to download approximately {downloadSizeMB} MB of AI models to work offline. */
        modalDownloadDescription: (arg0: { downloadSizeMB: unknown }) => LocalizedString;
        /** This includes models for transcription and voice activity detection. */
        modalModelsDescription: () => LocalizedString;
        /** Wi-Fi connection required to download models */
        wifiRequired: () => LocalizedString;
        /** Could not confirm that you are on Wi-Fi. Downloading may use mobile data. */
        unknownConnectionWarning: () => LocalizedString;
        /** Open Wi-Fi Settings */
        openWifiSettings: () => LocalizedString;
        /** Download on cellular */
        downloadAnyway: () => LocalizedString;
        /** Continue anyway */
        continueAnyway: () => LocalizedString;
        /** Remind Me Later */
        remindMeLater: () => LocalizedString;
    };
    transcript: {
        /** Transcript */
        title: () => LocalizedString;
    };
    patients: {
        /** Search subjects... */
        searchPlaceholder: () => LocalizedString;
        /** Last encounter: */
        lastEncounter: () => LocalizedString;
    };
    recordButton: {
        /** Record */
        record: () => LocalizedString;
        /** Stop */
        stop: () => LocalizedString;
    };
    activity: {
        /** Loading… */
        loading: () => LocalizedString;
        /** Starting… */
        starting: () => LocalizedString;
        /** Done */
        done: () => LocalizedString;
        /** Warning */
        warning: () => LocalizedString;
        /** An error occurred */
        error: () => LocalizedString;
    };
    status: {
        /** Ready */
        readyTitle: () => LocalizedString;
        /** No pending tasks. */
        readySubtitle: () => LocalizedString;
    };
    download: {
        /** Downloading {capability}… */
        downloading: (arg: { capability: unknown }) => LocalizedString;
        /** Downloading… {percentage}% */
        downloadingProgress: (arg: { percentage: unknown }) => LocalizedString;
        /** Downloading speaker identification model… */
        speakerModel: () => LocalizedString;
        /** Downloading speaker identification model… {percentage}% */
        speakerModelProgress: RequiredParams<'percentage'>;
        /** Speaker model downloaded successfully */
        speakerModelSuccess: () => LocalizedString;
        /** Failed to download speaker model */
        speakerModelError: () => LocalizedString;
        /** Connect to Wi-Fi to download the model */
        wifiRequired: () => LocalizedString;
        /** No internet connection. The download resumes when you are back online */
        offline: () => LocalizedString;
    };
    ui: {
        /** Interface language */
        language: () => LocalizedString;
        /** Practice languages */
        practiceLanguages: () => LocalizedString;
    };
    shell: {
        /** Encounters */
        tabEncounters: () => LocalizedString;
        /** Subjects */
        tabPatients: () => LocalizedString;
        /** Settings */
        tabSettings: () => LocalizedString;
        /** Back */
        back: () => LocalizedString;
        /** Close */
        close: () => LocalizedString;
        /** More actions */
        more: () => LocalizedString;
        /** Export */
        export: () => LocalizedString;
        /** Search in text */
        search: () => LocalizedString;
        /** encrypted */
        encrypted: () => LocalizedString;
    };
    launch: {
        /** Opening the encrypted vault… */
        opening: () => LocalizedString;
        /** Takes notes. Never interprets. */
        tagline: () => LocalizedString;
        /** Loading */
        loading: () => LocalizedString;
    };
    unlock: {
        /** Tiro is locked */
        title: () => LocalizedString;
        /** Your encounters stay encrypted until you unlock. */
        subtitle: () => LocalizedString;
        /** Unlock with biometrics */
        faceId: () => LocalizedString;
        /** Use the master password */
        password: () => LocalizedString;
    };
    unlockVault: {
        /** Master password */
        masterPassword: () => LocalizedString;
        /** Unlock */
        submit: () => LocalizedString;
        /** Wrong master password. */
        errorWrongPassword: () => LocalizedString;
        /** This device cannot read its security keyfile. */
        errorKeyfile: () => LocalizedString;
        /** The vault could not be opened. Your encounters stay encrypted and nothing was changed. */
        errorVaultUnavailable: () => LocalizedString;
        /** Unlock with biometrics */
        unlockWithBiometry: () => LocalizedString;
        /** Authenticate to unlock Tiro Scribe */
        biometryPrompt: () => LocalizedString;
        /** Cancel */
        biometryCancel: () => LocalizedString;
        /** Biometric unlock is unavailable. Enter your master password. */
        errorBiometryUnavailable: () => LocalizedString;
        /** Still failing? Reset the vault… */
        openVaultRecovery: () => LocalizedString;
    };
    vaultRecovery: {
        /** Vault setup incomplete */
        title: () => LocalizedString;
        /** The encrypted vault was found, but its setup never finished — likely an interrupted first launch. Resetting deletes the unfinished local data and restarts setup from the beginning. */
        message: () => LocalizedString;
        /** Reset and start setup */
        reset: () => LocalizedString;
        /** The reset failed. Try again. */
        errorReset: () => LocalizedString;
        /** Resetting permanently deletes the unfinished local data of this vault. */
        confirmBody: () => LocalizedString;
        /** Erase permanently */
        confirmErase: () => LocalizedString;
        /** Cancel */
        confirmCancel: () => LocalizedString;
    };
    vaultInaccessible: {
        /** Vault temporarily inaccessible */
        title: () => LocalizedString;
        /** The phone's secure keychain is not available yet — this happens right after a restart, before the first unlock. Your sessions stay safe; Tiro will retry. */
        message: () => LocalizedString;
        /** Try again */
        retry: () => LocalizedString;
    };
    incompatible: {
        /** This phone cannot run Tiro */
        title: () => LocalizedString;
        /** Transcription runs entirely on the device. It needs a recent phone. */
        subtitle: () => LocalizedString;
        /** Requirement */
        requirement: () => LocalizedString;
        /** This phone */
        yours: () => LocalizedString;
        /** Recommended phones */
        recommended: () => LocalizedString;
        /** Recommended devices: {devices}. */
        recommendedList: (arg: { devices: unknown }) => LocalizedString;
        /** Learn more */
        learnMore: () => LocalizedString;
    };
    welcome: {
        /** Your encounters, transcribed without leaving your phone */
        title: () => LocalizedString;
        /** Nothing leaves the phone */
        promiseLocalTitle: () => LocalizedString;
        /** Recording, transcription and storage happen here, encrypted. */
        promiseLocalBody: () => LocalizedString;
        /** Transcribed later */
        promiseLaterTitle: () => LocalizedString;
        /** Record now; Tiro transcribes while the phone charges. */
        promiseLaterBody: () => LocalizedString;
        /** No audio is kept */
        promiseAudioTitle: () => LocalizedString;
        /** Encrypted audio is destroyed as soon as it is transcribed. */
        promiseAudioBody: () => LocalizedString;
        /** Get started */
        start: () => LocalizedString;
        /** I have a recovery kit */
        restore: () => LocalizedString;
    };
    restoreVault: {
        /** Restore your vault */
        title: () => LocalizedString;
        /** Enter the recovery code from your kit and choose a new master password. */
        subtitle: () => LocalizedString;
        /** Recovery code */
        codeLabel: () => LocalizedString;
        /** New master password */
        passwordLabel: () => LocalizedString;
        /** Confirm the new password */
        confirmLabel: () => LocalizedString;
        /** Restore my vault */
        submit: () => LocalizedString;
        /** Back */
        back: () => LocalizedString;
        /** No vault found on this device. */
        errorNoVault: () => LocalizedString;
        /** This recovery code does not match the vault on this device. */
        errorInvalidCode: () => LocalizedString;
        /** Failed to restore the vault. */
        errorGeneric: () => LocalizedString;
    };
    vault: {
        /** Step {current} · Your vault */
        step: (arg: { current: unknown }) => LocalizedString;
        /** Step {current} of {total} */
        progress: (arg: { current: unknown; total: unknown }) => LocalizedString;
        /** Create your vault */
        title: () => LocalizedString;
        /** Used to secure, back up and restore your encounters. Stays on this phone. */
        subtitle: () => LocalizedString;
        /** Encounter languages */
        languages: () => LocalizedString;
        /** Other… */
        other: () => LocalizedString;
        /** Email */
        email: () => LocalizedString;
        /** Master password */
        password: () => LocalizedString;
        /** Confirmation */
        confirm: () => LocalizedString;
        /** Strong · add a word to make it very strong */
        strong: () => LocalizedString;
        /** Nobody can reset this password. Without it or your kit, the data is lost. */
        warning: () => LocalizedString;
        /** Create my vault */
        create: () => LocalizedString;
        /** Too weak */
        strength0: () => LocalizedString;
        /** Weak · add a few words */
        strength1: () => LocalizedString;
        /** Medium · add a word to make it strong */
        strength2: () => LocalizedString;
        /** Strong */
        strength3: () => LocalizedString;
        /** Creating the vault… */
        creating: () => LocalizedString;
    };
    kitStep: {
        /** Step {current} · Backup */
        step: (arg: { current: unknown }) => LocalizedString;
        /** Keep your recovery kit */
        title: () => LocalizedString;
        /** The only way back in if you forget your master password. */
        subtitle: () => LocalizedString;
        /** Print */
        print: () => LocalizedString;
        /** Copy */
        copy: () => LocalizedString;
        /** I stored it somewhere safe */
        stored: () => LocalizedString;
        /** Enable biometric unlock */
        enableBiometry: () => LocalizedString;
        /** Biometric unlock could not be enabled. Continue without it or try again. */
        errorEnableBiometry: () => LocalizedString;
        /** Continue */
        continue: () => LocalizedString;
        /** Copied */
        copied: () => LocalizedString;
        /** Save as PDF */
        share: () => LocalizedString;
        /** Recovery code */
        codeLabel: () => LocalizedString;
    };
    models: {
        /** Step {current} · On-device intelligence */
        step: (arg: { current: unknown }) => LocalizedString;
        /** Installing the models */
        title: () => LocalizedString;
        /** Downloaded once. Afterwards everything works offline. */
        subtitle: () => LocalizedString;
        /** Transcription */
        transcription: () => LocalizedString;
        /** Voices and speakers */
        voice: () => LocalizedString;
        /** Mini summary */
        summary: () => LocalizedString;
        /** On Wi-Fi */
        wifi: () => LocalizedString;
        /** Enter Tiro */
        enter: () => LocalizedString;
        /** Ready */
        ready: () => LocalizedString;
        /** Waiting */
        waiting: () => LocalizedString;
        /** You can already record: the download continues in the background. */
        background: () => LocalizedString;
    };
    backgroundExecution: {
        /** {count} encounters remaining */
        remainingEncounters: (arg: { count: unknown }) => LocalizedString;
        /** Track transcription in the background */
        permissionTitle: () => LocalizedString;
        /** Tiro Scribe shows a discreet notification while transcribing a session in the background. No clinical data is ever displayed. */
        permissionBody: () => LocalizedString;
        /** Allow notifications */
        permissionAllow: () => LocalizedString;
        /** Later */
        permissionLater: () => LocalizedString;
    };
    homeScreen: {
        /** Encounters */
        title: () => LocalizedString;
        /** On the device */
        onDevice: () => LocalizedString;
        /** Start an encounter */
        start: () => LocalizedString;
        /** Microphone ready · transcribed later, while charging */
        startDetail: () => LocalizedString;
        /** To transcribe */
        toTranscribe: () => LocalizedString;
        /** See all */
        seeAll: () => LocalizedString;
        /** Running · {percent}% */
        running: (arg: { percent: unknown }) => LocalizedString;
        /** {count} waiting */
        waiting: (arg: { count: unknown }) => LocalizedString;
        /** At next charge */
        nextCharge: () => LocalizedString;
        /** Recent */
        recent: () => LocalizedString;
        recentDateFormat: () => LocalizedString;
        /** Your encounters will appear here once recorded. */
        empty: () => LocalizedString;
        /** Models are not installed */
        setupTitle: () => LocalizedString;
        /** Transcription is unavailable until then. */
        setupBody: () => LocalizedString;
        /** Install */
        setupAction: () => LocalizedString;
        /** Your first encounter */
        emptyTitle: () => LocalizedString;
        /** Encounters will appear here. Here is how it goes: */
        emptyBody: () => LocalizedString;
        /** Record */
        emptyRecordTitle: () => LocalizedString;
        /** Place the phone between you, then forget it. */
        emptyRecordBody: () => LocalizedString;
        /** Plug in at night */
        emptyChargeTitle: () => LocalizedString;
        /** Tiro transcribes while charging, then destroys the audio. */
        emptyChargeBody: () => LocalizedString;
        /** Read it back */
        emptyReadTitle: () => LocalizedString;
        /** Transcript, your notes and a mini summary on demand. */
        emptyReadBody: () => LocalizedString;
        /** {count} out of habit */
        outOfHabit: (arg: { count: unknown }) => LocalizedString;
        /** {size} GB free */
        freeSpace: (arg: { size: unknown }) => LocalizedString;
    };
    preEncounter: {
        /** Ready to record */
        title: () => LocalizedString;
        /** With whom? */
        who: () => LocalizedString;
        /** Recognise by voice */
        auto: () => LocalizedString;
        /** Choose the subject */
        manual: () => LocalizedString;
        /** Tiro identifies the subject during analysis. You confirm if the voice is new. */
        autoHint: () => LocalizedString;
        /** Change */
        change: () => LocalizedString;
        /** Last time: */
        lastTime: () => LocalizedString;
        /** Do not disturb */
        doNotDisturb: () => LocalizedString;
        /** Silences calls and notifications */
        doNotDisturbDetail: () => LocalizedString;
        /** Start recording */
        start: () => LocalizedString;
        /** Place the phone between you. Encrypted, nothing leaves. */
        footnote: () => LocalizedString;
    };
    recording: {
        /** Encrypted recording */
        badge: () => LocalizedString;
        /** since {time} */
        since: (arg: { time: unknown }) => LocalizedString;
        /** You can turn the phone over. Recording continues with the screen off. */
        hint: () => LocalizedString;
        /** Pause */
        pause: () => LocalizedString;
        /** Resume */
        resume: () => LocalizedString;
        /** Slide to end */
        slide: () => LocalizedString;
    };
    encounterSaved: {
        /** Encounter saved */
        badge: () => LocalizedString;
        /** Encrypted on this phone. Transcribed at next charge, then the audio is destroyed. */
        body: () => LocalizedString;
        /** Plug in tonight · about {minutes} min of transcription */
        charge: (arg: { minutes: unknown }) => LocalizedString;
        /** Plug in tonight to start the transcription */
        chargeShort: () => LocalizedString;
        /** Back to encounters */
        back: () => LocalizedString;
    };
    queue: {
        /** To transcribe */
        title: () => LocalizedString;
        /** Charging · transcription active */
        charging: () => LocalizedString;
        /** About {minutes} min for {count} encounters */
        remaining: (arg: { count: unknown; minutes: unknown }) => LocalizedString;
        /** Decrypt */
        decrypt: () => LocalizedString;
        /** Voice */
        voice: () => LocalizedString;
        /** Text */
        text: () => LocalizedString;
        /** Speakers */
        speakers: () => LocalizedString;
        /** Resumes where it stopped if the app closes */
        resumes: () => LocalizedString;
        /** {stage} · {percent}% · resumes where it stopped if the app closes */
        runningDetail: (arg: { percent: unknown; stage: unknown }) => LocalizedString;
        /** Next */
        next: () => LocalizedString;
        /** pending */
        pending: () => LocalizedString;
        /** Failed pass · retrying automatically */
        retryWait: () => LocalizedString;
        /** Interrupted at {percent}% */
        interrupted: (arg: { percent: unknown }) => LocalizedString;
        /** Resume */
        resume: () => LocalizedString;
        /** Encrypted audio is destroyed as soon as transcription ends. No copy remains. */
        destroyed: () => LocalizedString;
    };
    encounter: {
        /** Encounter {rank} */
        nth: (arg: { rank: unknown }) => LocalizedString;
        /** {duration} · transcribed on the device · audio destroyed */
        meta: (arg: { duration: unknown }) => LocalizedString;
        /** Mini summary */
        summary: () => LocalizedString;
        /** Written on the device, on demand */
        summaryDetail: () => LocalizedString;
        /** Generate */
        generate: () => LocalizedString;
        /** Subject */
        patient: () => LocalizedString;
        /** You */
        you: () => LocalizedString;
        /** {days} days after the previous one */
        sinceLast: (arg: { days: unknown }) => LocalizedString;
        /** Time */
        time: () => LocalizedString;
        /** Duration */
        duration: () => LocalizedString;
        /** by voice */
        recognised: () => LocalizedString;
        /** Analysis done · audio destroyed */
        analysisDone: () => LocalizedString;
        /** Details */
        details: () => LocalizedString;
        /** Your encounter notes */
        notes: () => LocalizedString;
        /** Edit */
        edit: () => LocalizedString;
        /** Read the transcript */
        read: () => LocalizedString;
        /** {lines} lines · 2 speakers */
        readDetail: (arg: { lines: unknown }) => LocalizedString;
    };
    analysis: {
        /** Analysis */
        title: () => LocalizedString;
        /** Encounter */
        back: () => LocalizedString;
        /** Decryption */
        decrypt: () => LocalizedString;
        /** In memory, never on disk */
        decryptDetail: () => LocalizedString;
        /** Transcription */
        transcription: () => LocalizedString;
        /** Speakers */
        speakers: () => LocalizedString;
        /** You and one other voice */
        speakersDetail: () => LocalizedString;
        /** Audio destroyed */
        destroyed: () => LocalizedString;
        /** No sound of the encounter remains */
        destroyedDetail: () => LocalizedString;
        /** Subject recognition */
        recognition: () => LocalizedString;
        /** Your confirmation is needed */
        recognitionAsk: () => LocalizedString;
        /** Mini summary */
        summary: () => LocalizedString;
        /** On demand, from the encounter */
        summaryDetail: () => LocalizedString;
        /** This voice matches no subject */
        unknownTitle: () => LocalizedString;
        /** The closest is {name}, without certainty. Who is it? */
        unknownBody: (arg: { name: unknown }) => LocalizedString;
        /** New subject */
        newPatient: () => LocalizedString;
        /** It is {name} */
        itIs: (arg: { name: unknown }) => LocalizedString;
        /** Other subject… */
        other: () => LocalizedString;
        /** Recognition compares the voice print, never the content. You can correct it later from the encounter. */
        footnote: () => LocalizedString;
    };
    exportSheet: {
        /** Export the encounter */
        title: () => LocalizedString;
        /** Format */
        format: () => LocalizedString;
        /** PDF */
        pdf: () => LocalizedString;
        /** Text */
        text: () => LocalizedString;
        /** Content */
        content: () => LocalizedString;
        /** Full transcript */
        transcript: () => LocalizedString;
        /** Mini summary */
        summary: () => LocalizedString;
        /** Encounter notes */
        notes: () => LocalizedString;
        /** Mask proper names */
        maskNames: () => LocalizedString;
        /** People and places replaced by [NAME], [PLACE] */
        maskNamesDetail: () => LocalizedString;
        /** Share… */
        share: () => LocalizedString;
        /** The file is created on the device, then handed to the app you choose. */
        footnote: () => LocalizedString;
    };
    patientList: {
        /** Subjects */
        title: () => LocalizedString;
        /** Recognised by voice · no name stored */
        subtitle: () => LocalizedString;
        /** Search a subject */
        search: () => LocalizedString;
        /** By last encounter */
        byLast: () => LocalizedString;
        /** Sort */
        sort: () => LocalizedString;
        /** Subjects appear after their first analysed encounter. */
        empty: () => LocalizedString;
        /** Subject {number} */
        pseudonym: (arg: { number: unknown }) => LocalizedString;
        /** 1 encounter */
        encounterOne: () => LocalizedString;
        /** {nb} encounters */
        encounterMany: (arg: { nb: unknown }) => LocalizedString;
        /** Analysing */
        analysing: () => LocalizedString;
        /** MMM D */
        dateFormat: () => LocalizedString;
    };
    patientSheet: {
        /** Recognised by voice · {count} encounters */
        recognised: (arg: { count: unknown }) => LocalizedString;
        /** First encounter */
        firstEncounter: () => LocalizedString;
        /** Average rhythm */
        rhythm: () => LocalizedString;
        /** Total time */
        total: () => LocalizedString;
        /** Average length */
        average: () => LocalizedString;
        /** Last encounter */
        last: () => LocalizedString;
        /** Open the encounter */
        open: () => LocalizedString;
        /** Your note: {note} */
        yourNote: (arg: { note: unknown }) => LocalizedString;
        /** Previous encounters */
        previous: () => LocalizedString;
        /** MMMM D, YYYY */
        dateFormat: () => LocalizedString;
    };
    settingsHome: {
        /** Settings */
        title: () => LocalizedString;
        /** Your profile */
        profile: () => LocalizedString;
        /** Security */
        security: () => LocalizedString;
        /** Models and storage */
        storage: () => LocalizedString;
        /** Processing */
        processing: () => LocalizedString;
        /** Recalibrate my voice */
        voice: () => LocalizedString;
        /** About */
        about: () => LocalizedString;
        /** Master password */
        securityPassword: () => LocalizedString;
        /** Master password and biometrics */
        securityPasswordAndBiometry: () => LocalizedString;
        /** {size} MB */
        sizeMegabytes: (arg: { size: unknown }) => LocalizedString;
        /** {size} GB */
        sizeGigabytes: (arg: { size: unknown }) => LocalizedString;
        /** Tiro {version} · free, serverless. Nothing you record leaves this phone. */
        footer: (arg: { version: unknown }) => LocalizedString;
    };
    voicePage: {
        /** Record a few seconds of your voice: Tiro updates the voice print that tells your voice apart from your patients'. */
        detail: () => LocalizedString;
        /** Voice recalibrated. Upcoming encounters will use the new print. */
        done: () => LocalizedString;
    };
    profilePage: {
        /** Your profile */
        title: () => LocalizedString;
        /** Transcription */
        transcription: () => LocalizedString;
        /** Encounter languages */
        languages: () => LocalizedString;
        /** Account */
        account: () => LocalizedString;
        /** Email */
        email: () => LocalizedString;
        /** Used to secure and restore your vault. Stays on this phone. */
        footnote: () => LocalizedString;
    };
    securityPage: {
        /** App access */
        access: () => LocalizedString;
        /** Biometric unlock on open */
        faceId: () => LocalizedString;
        /** Auto-lock */
        autoLock: () => LocalizedString;
        /** Encrypted vault */
        vault: () => LocalizedString;
        /** Change master password */
        changePassword: () => LocalizedString;
        /** Biometric unlock could not be changed. Your master password still works. */
        errorBiometry: () => LocalizedString;
        /** Recovery kit */
        kit: () => LocalizedString;
        /** Saved */
        kitSaved: () => LocalizedString;
        /** Audio and transcripts are encrypted with AES-256 using a key kept in the phone secure chip. */
        footnote: () => LocalizedString;
    };
    storagePage: {
        /** used by Tiro */
        used: () => LocalizedString;
        /** Models */
        models: () => LocalizedString;
        /** Encounters to transcribe (encrypted audio) */
        pending: () => LocalizedString;
        /** Transcripts */
        transcripts: () => LocalizedString;
        /** Installed models */
        installed: () => LocalizedString;
        /** Transcription language */
        language: () => LocalizedString;
        /** Transcription */
        transcription: () => LocalizedString;
        /** Mini summary */
        summary: () => LocalizedString;
        /** Voices and speakers */
        voice: () => LocalizedString;
    };
    processingPage: {
        /** When to transcribe */
        when: () => LocalizedString;
        /** While charging only */
        charging: () => LocalizedString;
        /** Recommended · no battery impact */
        chargingDetail: () => LocalizedString;
        /** While charging, at night */
        night: () => LocalizedString;
        /** Between 10 pm and 7 am */
        nightDetail: () => LocalizedString;
        /** As soon as possible */
        asap: () => LocalizedString;
        /** May slow down and heat the phone */
        asapDetail: () => LocalizedString;
        /** After transcription */
        after: () => LocalizedString;
        /** Prepare the mini summary */
        prepare: () => LocalizedString;
        /** Otherwise generated on demand */
        prepareDetail: () => LocalizedString;
        /** Notify when ready */
        notify: () => LocalizedString;
        /** Notification without encounter content */
        notifyDetail: () => LocalizedString;
        /** In every case, encrypted audio is destroyed as soon as transcription ends. */
        footnote: () => LocalizedString;
    };
    languageName: {
        /** French */
        fr: () => LocalizedString;
        /** English */
        en: () => LocalizedString;
        /** German */
        de: () => LocalizedString;
        /** Spanish */
        es: () => LocalizedString;
        /** Italian */
        it: () => LocalizedString;
    };
    voiceStep: {
        /** Step {current} · Your voice */
        step: (arg: { current: unknown }) => LocalizedString;
        /** Read this text aloud */
        title: () => LocalizedString;
        /** Tiro will tell your voice apart from your patients'. */
        subtitle: () => LocalizedString;
        /** The North Wind and the Sun were disputing which was the stronger, when a traveller came along wrapped in a warm cloak. */
        passage: () => LocalizedString;
        /** Your voice print never leaves this phone */
        footnote: () => LocalizedString;
    };
    encounterScreen: {
        defaultPatientName: () => LocalizedString;
        durationMinutes: (arg: { nb: unknown }) => LocalizedString;
        talkSection: () => LocalizedString;
        talkTurns: (arg: { nb: unknown }) => LocalizedString;
        talkShare: (arg: { percent: unknown }) => LocalizedString;
        titleFormat: () => LocalizedString;
        /** View */
        tabsLabel: () => LocalizedString;
        /** Transcript */
        tabTranscript: () => LocalizedString;
        /** Voice */
        tabVoice: () => LocalizedString;
        /** Summary */
        tabSummary: () => LocalizedString;
        /** The clinical summary is not available yet. */
        summaryEmpty: () => LocalizedString;
        /** Generate the summary now */
        summaryGenerate: () => LocalizedString;
        /** Summary in progress — {count} blocks processed */
        summaryInProgress: (arg: { count: unknown }) => LocalizedString;
        /** Timing cues: response delay, silences over 2 s, overlaps, and pace when it leaves the encounter range. */
        timingNote: () => LocalizedString;
        /** transcribed on device · audio destroyed */
        processedOnDevice: () => LocalizedString;
        recoveredRecordingNotice: () => LocalizedString;
        noSpeechDetected: () => LocalizedString;
        /** response after {seconds} s */
        responseDelay: (arg: { seconds: unknown }) => LocalizedString;
        /** silence {seconds} s */
        silence: (arg: { seconds: unknown }) => LocalizedString;
        /** talks over you · {seconds} s */
        overlap: (arg: { seconds: unknown }) => LocalizedString;
        /** {seconds} s */
        pauseShort: (arg: { seconds: unknown }) => LocalizedString;
        /** Pause of {seconds} seconds */
        pauseLong: (arg: { seconds: unknown }) => LocalizedString;
        /** fast pace · {rate} words/min */
        paceFast: (arg: { rate: unknown }) => LocalizedString;
        /** slow pace · {rate} words/min */
        paceSlow: (arg: { rate: unknown }) => LocalizedString;
    };
    voiceTab: {
        /** 1 voice change */
        bannerOne: () => LocalizedString;
        /** {count} voice changes */
        bannerMany: (arg: { count: unknown }) => LocalizedString;
        /** Compared with their usual encounters */
        headlineContext: () => LocalizedString;
        /** and 1 other change */
        headlineMoreOne: () => LocalizedString;
        /** and {count} other changes */
        headlineMoreMany: (arg: { count: unknown }) => LocalizedString;
        /** Everything else looks as usual. */
        restUsual: () => LocalizedString;
        /** What changes */
        changesSection: () => LocalizedString;
        /** As usual */
        usualSection: () => LocalizedString;
        /** this encounter */
        sinceOne: () => LocalizedString;
        /** {count} encounters */
        sinceMany: (arg: { count: unknown }) => LocalizedString;
        /** Usually {usual} {unit}, today {value} {unit} */
        figureLabel: (arg: { unit: unknown; usual: unknown; value: unknown }) => LocalizedString;
        /** {level} gap, on a slight, clear, strong scale */
        levelLabel: (arg: { level: unknown }) => LocalizedString;
        /** slight */
        levelSlight: () => LocalizedString;
        /** clear */
        levelClear: () => LocalizedString;
        /** strong */
        levelStrong: () => LocalizedString;
        /** Figures: their usual value → today. The gap is judged against their own variation over their last {count} well-recorded encounters. Voice landmarks, not an interpretation. */
        footnote: (arg: { count: unknown }) => LocalizedString;
        /** Pitch of the voice */
        aspectPitch: () => LocalizedString;
        /** Speech rate */
        aspectPace: () => LocalizedString;
        /** Pauses */
        aspectPauses: () => LocalizedString;
        /** Voice volume */
        aspectVolume: () => LocalizedString;
        /** Rhythm of the exchanges */
        aspectExchange: () => LocalizedString;
        /** The voice analysis is not available yet. */
        unavailableTitle: () => LocalizedString;
        /** It shows once the encounter is processed on the device. */
        unavailableBody: () => LocalizedString;
        /** Analysis in progress */
        processingTitle: () => LocalizedString;
        /** Tiro is still measuring this encounter’s voice. It will appear here as soon as the analysis finishes. */
        processingBody: () => LocalizedString;
        /** Their voice matches their usual encounters. */
        stableTitle: () => LocalizedString;
        /** Their usual voice is still being learned. */
        buildingTitle: () => LocalizedString;
        /** {missing} more encounters before telling what changes. */
        buildingBody: (arg: { missing: unknown }) => LocalizedString;
        /** {current} of {total} encounters */
        buildingProgress: (arg: { current: unknown; total: unknown }) => LocalizedString;
        /** This encounter is not compared. */
        notComparableTitle: () => LocalizedString;
        /** Comparing it could suggest a change that is not one. It does not join their habit. */
        notComparableBody: () => LocalizedString;
        /** Not enough speech from the subject */
        issueNotEnoughSpeech: () => LocalizedString;
        /** Too much background noise */
        issueNoisyRoom: () => LocalizedString;
        /** A different device than usual */
        issueOtherDevice: () => LocalizedString;
        /** Voice */
        detailBack: () => LocalizedString;
        /** Today {value} {unit}, usually around {usual} {unit}. */
        detailToday: (arg: { unit: unknown; usual: unknown; value: unknown }) => LocalizedString;
        /** Their last encounters */
        recentTitle: () => LocalizedString;
        /** {count} of the last {total} encounters out of their habit */
        recentLabel: (arg: { count: unknown; total: unknown }) => LocalizedString;
        /** Out of their habit in this encounter. */
        recentSinceOne: () => LocalizedString;
        /** Out of their habit for {count} encounters. */
        recentSinceMany: (arg: { count: unknown }) => LocalizedString;
        /** What is counted */
        definitionTitle: () => LocalizedString;
        /** Technical details */
        technicalTitle: () => LocalizedString;
        /** Today’s measure */
        technicalValue: () => LocalizedString;
        /** Their habit */
        technicalHabit: () => LocalizedString;
        /** Gap to the median */
        technicalGap: () => LocalizedString;
        /** {amount} × their typical variation */
        technicalGapValue: (arg: { amount: unknown }) => LocalizedString;
        /** Reference encounters */
        technicalReference: () => LocalizedString;
        /** Subject speech */
        technicalSpoken: () => LocalizedString;
        /** Excluded turns */
        technicalExcluded: () => LocalizedString;
        /** {minutes} min */
        minutes: (arg: { minutes: unknown }) => LocalizedString;
        /** {low} – {high} {unit} */
        range: (arg: { high: unknown; low: unknown; unit: unknown }) => LocalizedString;
        /** A voice landmark, not a diagnosis. */
        disclaimer: () => LocalizedString;
        /** Hz */
        unitHertz: () => LocalizedString;
        /** semitones */
        unitSemitones: () => LocalizedString;
        /** syll./s */
        unitSyllablesPerSecond: () => LocalizedString;
        /** /min */
        unitPerMinute: () => LocalizedString;
        /** % */
        unitPercent: () => LocalizedString;
        /** s */
        unitSeconds: () => LocalizedString;
        /** dB */
        unitDecibels: () => LocalizedString;
        /** Higher voice */
        titleMedianPitchUp: () => LocalizedString;
        /** Lower voice */
        titleMedianPitchDown: () => LocalizedString;
        /** More varied intonation */
        titlePitchVariabilityUp: () => LocalizedString;
        /** Less varied intonation */
        titlePitchVariabilityDown: () => LocalizedString;
        /** Wider pitch range */
        titlePitchRangeUp: () => LocalizedString;
        /** Narrower pitch range */
        titlePitchRangeDown: () => LocalizedString;
        /** Faster speech */
        titleArticulationRateUp: () => LocalizedString;
        /** Slower speech */
        titleArticulationRateDown: () => LocalizedString;
        /** More long pauses */
        titleLongPausesUp: () => LocalizedString;
        /** Fewer long pauses */
        titleLongPausesDown: () => LocalizedString;
        /** More silence in their speech */
        titlePauseRatioUp: () => LocalizedString;
        /** Less silence in their speech */
        titlePauseRatioDown: () => LocalizedString;
        /** Longer pauses */
        titleMedianPauseDurationUp: () => LocalizedString;
        /** Shorter pauses */
        titleMedianPauseDurationDown: () => LocalizedString;
        /** Louder voice */
        titleRelativeIntensityUp: () => LocalizedString;
        /** Softer voice */
        titleRelativeIntensityDown: () => LocalizedString;
        /** More variable volume */
        titleIntensityVariabilityUp: () => LocalizedString;
        /** Steadier volume */
        titleIntensityVariabilityDown: () => LocalizedString;
        /** Longer response delay */
        titleResponseDelayUp: () => LocalizedString;
        /** Shorter response delay */
        titleResponseDelayDown: () => LocalizedString;
        /** Talks more */
        titleTalkTimeUp: () => LocalizedString;
        /** Talks less */
        titleTalkTimeDown: () => LocalizedString;
        /** Longer turns */
        titleTurnLengthUp: () => LocalizedString;
        /** Shorter turns */
        titleTurnLengthDown: () => LocalizedString;
        /** The usual pitch of their voice while speaking. */
        definitionMedianPitch: () => LocalizedString;
        /** How much the pitch of their voice varies across their sentences. */
        definitionPitchVariability: () => LocalizedString;
        /** The span between their lowest and highest notes, extremes left out. */
        definitionPitchRange: () => LocalizedString;
        /** Their speaking speed, pauses left out. */
        definitionArticulationRate: () => LocalizedString;
        /** A silence of more than 2 seconds in the middle of their speech, counted per minute of speech. Silences between two speakers do not count. */
        definitionLongPauses: () => LocalizedString;
        /** The share of silence within their turns. */
        definitionPauseRatio: () => LocalizedString;
        /** The typical length of their pauses in the middle of their speech. */
        definitionMedianPauseDuration: () => LocalizedString;
        /** The volume of their voice compared with yours, in the same encounter. */
        definitionRelativeIntensity: () => LocalizedString;
        /** How much the volume of their voice varies. */
        definitionIntensityVariability: () => LocalizedString;
        /** The time before answering, once you stop speaking. */
        definitionResponseDelay: () => LocalizedString;
        /** The share of the encounter the subject is speaking. */
        definitionTalkTime: () => LocalizedString;
        /** The typical length of one of their turns. */
        definitionTurnLength: () => LocalizedString;
        /** See this encounter’s figures */
        measuresShow: () => LocalizedString;
        /** Hide the figures */
        measuresHide: () => LocalizedString;
        /** Values measured today, not compared with their other encounters. */
        measuresNote: () => LocalizedString;
        /** Median pitch */
        nameMedianPitch: () => LocalizedString;
        /** Pitch variation */
        namePitchVariability: () => LocalizedString;
        /** Pitch range */
        namePitchRange: () => LocalizedString;
        /** Articulation rate */
        nameArticulationRate: () => LocalizedString;
        /** Long pauses */
        nameLongPauses: () => LocalizedString;
        /** Share of silence */
        namePauseRatio: () => LocalizedString;
        /** Pause length */
        nameMedianPauseDuration: () => LocalizedString;
        /** Volume compared with yours */
        nameRelativeIntensity: () => LocalizedString;
        /** Volume variation */
        nameIntensityVariability: () => LocalizedString;
        /** Response delay */
        nameResponseDelay: () => LocalizedString;
        /** Talk time */
        nameTalkTime: () => LocalizedString;
        /** Turn length */
        nameTurnLength: () => LocalizedString;
        /** Over the encounter */
        curvesSection: () => LocalizedString;
        /** Pitch, minute by minute */
        curvePitch: () => LocalizedString;
        /** Articulation rate, per 5 min */
        curvePace: () => LocalizedString;
        /** Voice volume, minute by minute */
        curveVolume: () => LocalizedString;
        /** med. {value} {unit} */
        curveMedian: (arg: { unit: unknown; value: unknown }) => LocalizedString;
        /** relative */
        curveRelative: () => LocalizedString;
        /** Grey band: their habit. */
        curveBand: () => LocalizedString;
        /** 0 min */
        axisStart: () => LocalizedString;
        /** {minutes} min */
        axisMinutes: (arg: { minutes: unknown }) => LocalizedString;
    };
};

export type Formatters = Record<string, never>;