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
        /** Retry */
        retry: string;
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
        /** Unlock with Face ID */
        withFaceId: string;
        /** Unlock with Touch ID */
        withTouchId: string;
        /** Unlock with biometrics */
        withBiometrics: string;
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
        biometryTitle: string;
        /** Cancel */
        biometryCancel: string;
        /** Biometric unlock is unavailable. Enter your master password. */
        errorBiometryUnavailable: string;
        /** Still failing? Reset the vault… */
        openVaultRecovery: string;
        /** Forgot password? */
        forgotPassword: string;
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
        /** The vault will not open */
        wontOpenTitle: string;
        /** Tiro cannot open your sessions. Try again first: nothing has been erased. */
        wontOpenMessage: string;
        /** Try again */
        retry: string;
        /** Reset the vault… */
        resetVault: string;
        /** Transcripts, summaries, subjects and voice measurements will be lost. Tiro keeps no copy anywhere else. */
        confirmWontOpenBody: string;
        /** Keep my sessions */
        confirmKeep: string;
        /** Erase everything permanently */
        confirmEraseAll: string;
        /** Erase all your sessions? */
        confirmWontOpenTitle: string;
        /** Resetting deletes the vault and everything in it, then restarts the setup from the beginning. */
        confirmWontOpenMessage: string;
    };
    kitRecovery: {
        /** Reopen with your kit */
        codeTitle: string;
        /** Enter the recovery code printed on your kit. */
        codeSubtitle: string;
        /** 12 characters, without I, O, 0 or 1. Case and dashes do not matter. */
        codeHint: string;
        /** The code is checked on this phone. Nothing is sent. */
        codeFootnote: string;
        /** Continue */
        continue: string;
        /** I don't have my kit */
        missingLink: string;
        /** Checking the code… */
        verifyingTitle: string;
        /** A few seconds. */
        verifyingBody: string;
        /** This code does not open this vault */
        codeRefusedTitle: string;
        /** Read each group again. The kit from another phone, or from a reset vault, does not work here. */
        codeRefusedBody: string;
        /** This phone cannot check the code */
        codeUnreadableTitle: string;
        /** The problem comes from the phone, not your code. Nothing has been erased. */
        codeUnreadableBody: string;
        /** Choose a new password */
        newPasswordTitle: string;
        /** It replaces the one you forgot. */
        newPasswordSubtitle: string;
        /** Code accepted. Your sessions are intact. */
        codeAccepted: string;
        /** New master password */
        newPasswordLabel: string;
        /** Confirmation */
        confirmationLabel: string;
        /** Save and open */
        saveAndOpen: string;
        /** Your kit stays valid, with the same code. Put it somewhere safe again. */
        kitStaysValid: string;
        /** Password must be at least 8 characters. */
        passwordTooShort: string;
        /** Passwords do not match. */
        passwordMismatch: string;
        /** The password was not saved */
        passwordNotSavedTitle: string;
        /** Your sessions are intact and your code still works. */
        passwordNotSavedBody: string;
        /** Don't have your kit? */
        missingTitle: string;
        /** Without your password or your kit, nobody can reopen your sessions. Not even Tiro. */
        missingBody: string;
        /** Where to look */
        whereTitle: string;
        /** A printed sheet */
        wherePrinted: string;
        /** A PDF, on a computer or online */
        wherePdf: string;
        /** A code saved in a password manager */
        whereManager: string;
        /** Enter the code */
        enterCode: string;
        /** Try a password again */
        retryPassword: string;
        /** As a last resort, you can start over with an empty vault. Your sessions will be erased. */
        resetWarning: string;
        /** Reset the vault… */
        resetVault: string;
        /** Password */
        backToPassword: string;
        /** Kit code */
        backToCode: string;
    };

    incompatible: {
        /** This phone cannot run Tiro */
        title: string;
        /** Transcription runs entirely on the device. It needs a recent phone. */
        subtitle: string;
        /** Memory */
        memory: string;
        /** System */
        system: string;
        /** Processor */
        processor: string;
        /** {size} GB */
        gigabytes: RequiredParams<'size'>;
        /** {os} {version}+ */
        systemRequired: RequiredParams<'os' | 'version'>;
        /** 64-bit */
        processorRequired: string;
        /** Unknown */
        unknown: string;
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
        /** {value} required */
        requiredValue: RequiredParams<'value'>;
        /** {value} · ok */
        met: RequiredParams<'value'>;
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
    };

    vault: {
        /** Step {current} · Your vault */
        step: RequiredParams<'current'>;
        /** Step {current} of {total} */
        progress: RequiredParams<'current' | 'total'>;
        /** Create your vault */
        title: string;
        /** Used to protect your encounters. Stays on this phone. */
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
        /** Installing the models */
        title: string;
        /** Downloaded once. Afterwards everything works offline. */
        subtitle: string;
        /** Voice detection */
        voiceDetection: string;
        /** Voice recognition */
        voiceRecognition: string;
        /** Transcription */
        transcription: string;
        /** Mini summary */
        summary: string;
        /** Ready */
        ready: string;
        /** Waiting */
        waiting: string;
        /** Failed */
        failed: string;
        /** Retry */
        retry: string;
        /** {percent}% */
        percent: RequiredParams<'percent'>;
        /** On Wi-Fi · {downloaded} of {total} */
        wifiProgress: RequiredParams<'downloaded' | 'total'>;
        /** You can start recording once the installation is finished. It continues if you leave this page. */
        recordNote: string;
        /** The models could not be loaded. Check the connection and try again. */
        loadFailed: string;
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
        /** All encounters */
        allEncounters: string;
        /** Running · {percent}% */
        running: RequiredParams<'percent'>;
        /** Paused · {percent}% */
        paused: RequiredParams<'percent'>;
        /** {count} waiting */
        waiting: RequiredParams<'count'>;
        /** At next charge */
        nextCharge: string;
        /** Queued */
        queued: string;
        /** Recent */
        recent: string;
        recentDateFormat: string;
        recentDateFormatOtherYear: string;
        /** Your encounters will appear here once recorded. */
        empty: string;
        /** {downloaded} of {total} */
        installPanelProgress: RequiredParams<'downloaded' | 'total'>;
        /** The models are not installed */
        installPanelNotInstalledTitle: string;
        /** {total} to download, just once, on Wi-Fi. */
        installPanelNotInstalledDetail: RequiredParams<'total'>;
        /** Install */
        installPanelInstall: string;
        /** Installation paused */
        installPanelPausedTitle: string;
        /** {downloaded} of {total}. It will resume when the network returns. */
        installPanelPausedDetail: RequiredParams<'downloaded' | 'total'>;
        /** It will resume when the network returns. */
        installPanelPausedDetailUnknown: string;
        /** The installation did not complete */
        installPanelFailedTitle: string;
        /** What is already downloaded is kept. */
        installPanelFailedDetail: string;
        /** Almost ready to record */
        recordBlockedInstallingTitle: string;
        /** As soon as the installation is finished. */
        recordBlockedInstallingDetail: string;
        /** Not ready to record yet */
        recordBlockedNotInstalledTitle: string;
        /** Install the models first. */
        recordBlockedNotInstalledDetail: string;
        /** Restart the installation. */
        recordBlockedFailedDetail: string;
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
        /** Transcript, voice and mini summary. */
        emptyReadBody: string;
        /** {count} out of habit */
        outOfHabit: RequiredParams<'count'>;
        /** analysis in progress */
        analysisInProgress: string;
        /** {size} GB free */
        freeSpace: RequiredParams<'size'>;
    };
    homePatientCard: {
        /** New subject to identify */
        newVoiceTitle: string;
        /** The closest is {name}, without certainty. */
        newVoiceClosest: RequiredParams<'name'>;
        /** Identify */
        identify: string;
        /** Give this subject a name */
        nameTitle: string;
        /** Name */
        name: string;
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
        /** Tiro recognises the subject during analysis. A new voice creates a new subject. */
        autoHint: string;
        /** Battery {percent} % */
        battery: RequiredParams<'percent'>;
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
        /** Last encounter: {date} · {encounters} */
        lastEncounter: RequiredParams<'date' | 'encounters'>;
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
        /** Microphone access is required to record the encounter. */
        permissionDenied: string;
        /** Open settings */
        openSettings: string;
        /** Listening */
        listeningTitle: string;
        /** Nobody is speaking right now. */
        listeningText: string;
        /** A little quiet */
        weakTitle: string;
        /** Recording continues. Moving the phone closer may help. */
        weakText: string;
        /** Good level */
        idealTitle: string;
        /** A little loud */
        strongTitle: string;
        /** Recording continues. Moving the phone a little further away may help. */
        strongText: string;
        /** Paused */
        pausedTitle: string;
        /** Nothing is being recorded. */
        pausedText: string;
        /** quiet */
        scaleWeak: string;
        /** good */
        scaleIdeal: string;
        /** loud */
        scaleStrong: string;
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
        /** On battery · transcription active */
        activeOnBattery: string;
        /** Waiting */
        queued: string;
        /** Transcription starts automatically. */
        queuedDetail: string;
        /** Waiting for charging */
        waitingForCharge: string;
        /** Plug the phone in to start transcription. */
        waitingForChargeDetail: string;
        /** Paused · phone too hot */
        coolingDown: string;
        /** Resumes automatically once cooled. */
        coolingDownDetail: string;
        /** Paused · last pass failed */
        retrying: string;
        /** Automatic retry. */
        retryingDetail: string;
        /** Waiting */
        title: string;
        /** Charging · transcription active */
        charging: string;
        /** Decrypt */
        decrypt: string;
        /** Voice */
        voice: string;
        /** Text */
        text: string;
        /** Speakers */
        speakers: string;
        /** Voice measurement */
        voiceMeasurement: string;
        /** {stage} · {percent}% */
        runningDetail: RequiredParams<'stage' | 'percent'>;
        /** pending */
        pending: string;
        /** Interrupted at {percent}% */
        interrupted: RequiredParams<'percent'>;
        /** Resume */
        resume: string;
        /** readable */
        readableInline: string;
        /** Encrypted audio is destroyed as soon as the analysis no longer needs it. No copy remains. */
        destroyed: string;
        /** No encounter waiting. */
        empty: string;
        /** After the running encounter */
        afterRunning: string;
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
        /** The encounter could not be loaded. */
        loadFailed: string;
        /** Encounter */
        back: string;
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
        /** Subject recognised */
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
        /** Who is it? */
        unknownBodyNoCandidate: string;
        /** New subject */
        newPatient: string;
        /** It is {name} */
        itIs: RequiredParams<'name'>;
        /** Other subject… */
        other: string;
        /** Choose a subject… */
        choosePatient: string;
        /** Recognition compares the voice print, never the content. You can correct it later from the encounter. */
        footnote: string;
        /** Identify and name */
        identify: string;
        /** Read the transcript */
        readTranscript: string;
        /** In progress */
        voiceMeasurementRunning: string;
        /** As soon as the voice is measured */
        destroyedWaiting: string;
    };
    patientIdentification: {
        /** Identify the voice */
        title: string;
        /** The encounter could not be loaded. */
        loadFailed: string;
        /** The mini summary has not been requested for this encounter yet. */
        summaryMissing: string;
        /** Whose voice is this? */
        associationTitle: string;
        /** It is {name} */
        itIs: RequiredParams<'name'>;
        /** Choose another subject… */
        chooseOther: string;
        /** None of these voices */
        noneOfThem: string;
        /** Subjects */
        selectorTitle: string;
        /** Search a subject */
        searchPlaceholder: string;
        /** The encounter could not be associated. Nothing changed: try again. */
        associateFailed: string;
        /** A name for this subject */
        nameTitle: string;
        /** Currently “{name}” */
        nameHint: RequiredParams<'name'>;
        /** Looking for three names… You can already write yours. */
        namesLoading: string;
        /** Suggest other names */
        regenerate: string;
        /** An image, never a real name */
        freeNamePlaceholder: string;
        /** Use “{name}” */
        useName: RequiredParams<'name'>;
        /** Keep “{name}” */
        keep: RequiredParams<'name'>;
        /** The name could not be saved. Try again. */
        saveFailed: string;
        /** The subject could not be confirmed. Try again. */
        confirmFailed: string;
        /** What was said */
        said: string;
        /** The closest is {name}, without certainty. */
        closest: RequiredParams<'name'>;
        /** Choose a subject… */
        chooseAny: string;
        /** It is a new subject */
        newPatient: string;
        /** Recognition compares the voiceprint, never the content. */
        footnote: string;
        /** Or write your own */
        freeNameLabel: string;
        /** Write a name */
        freeNameAlone: string;
        /** Use this name */
        useAny: string;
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
        /** Metadata (model, duration) */
        metadata: string;
        /** Sharing failed. Try again. */
        shareFailed: string;
        /** Sharing is not available on this device. */
        shareUnavailable: string;
        /** The encounter could not be loaded. */
        loadFailed: string;
        /** Share… */
        share: string;
        /** The file is created on the device, then handed to the app you choose. */
        footnote: string;
    };
    exportDocument: {
        /** Transcript */
        transcript: string;
        /** Summary */
        summary: string;
        /** Metadata */
        metadata: string;
        /** D MMMM YYYY */
        dateFormat: string;
        /** Date: {value} */
        date: RequiredParams<'value'>;
        /** Duration: {value} */
        duration: RequiredParams<'value'>;
        /** Model: {value} */
        model: RequiredParams<'value'>;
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
        /** New voice to confirm */
        newVoice: string;
        /** MMM D */
        dateFormat: string;
        /** MMM D, YYYY */
        dateFormatWithYear: string;
    };
    patientSheet: {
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
        /** The subject sheet could not be loaded. */
        loadFailed: string;
        /** Name this subject */
        namePatient: string;
        /** A symbolic name, never an identity. */
        namePatientHint: string;
        /** Every {count} days */
        rhythmDays: RequiredParams<'count'>;
        /** Every day */
        rhythmDay: string;
        /** {count} encounters since {month} */
        sinceMany: RequiredParams<'count' | 'month'>;
        /** 1 encounter in {month} */
        sinceOne: RequiredParams<'month'>;
        /** {since} · about every {count} days */
        sinceRhythmDays: RequiredParams<'since' | 'count'>;
        /** {since} · about every day */
        sinceRhythmDay: RequiredParams<'since'>;
        /** MMMM */
        monthFormat: string;
        /** MMMM YYYY */
        monthYearFormat: string;
        /** dddd D MMM */
        lastFormat: string;
        /** dddd D MMM YYYY */
        lastYearFormat: string;
        /** ddd D MMM */
        rowFormat: string;
        /** ddd D MMM YYYY */
        rowYearFormat: string;
        /** {duration} · {count} days before */
        daysBefore: RequiredParams<'duration' | 'count'>;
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
        /** Used to protect your vault. Stays on this phone. */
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
        /** In every case, the encrypted audio is destroyed as soon as the analysis no longer needs it. */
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
        /** {nb} min */
        durationMinutes: RequiredParams<'nb'>;
        /** Speaking time */
        talkSection: string;
        /** {nb} turns */
        talkTurns: RequiredParams<'nb'>;
        /** {percent}% */
        talkShare: RequiredParams<'percent'>;
        /** dddd D MMM · HH:mm */
        titleFormat: string;
        /** View */
        tabsLabel: string;
        /** Transcript */
        tabTranscript: string;
        /** Voice */
        tabVoice: string;
        /** Summary */
        tabSummary: string;
        /** Summary being prepared */
        summaryPreparingTitle: string;
        /** It will appear here in full. The transcript is already readable. */
        summaryPreparingBody: string;
        /** Summary at the next charge */
        summaryWaitingTitle: string;
        /** Tiro prepares it while the phone is charging. */
        summaryWaitingBody: string;
        /** Prepare it now */
        summaryWaitingAction: string;
        /** No summary yet */
        summaryOnDemandTitle: string;
        /** Tiro can write it on this phone, from the transcript. */
        summaryOnDemandBody: string;
        /** Prepare the summary */
        summaryOnDemandAction: string;
        /** The summary did not complete */
        summaryFailedTitle: string;
        /** The transcript is intact. */
        summaryFailedBody: string;
        /** Try again */
        summaryFailedAction: string;
        /** No summary for this encounter */
        summaryNothingTitle: string;
        /** No speech was detected. */
        summaryNothingNoSpeechBody: string;
        /** Written by Tiro on this phone, from the transcript. It may contain errors. */
        summaryOrigin: string;
        /** The encounter could not be loaded. */
        loadFailed: string;
        /** This encounter no longer exists. */
        gone: string;
        /** Open the subject profile */
        openPatientLabel: string;
        /** Timing cues: {cues}. */
        timingNote: RequiredParams<'cues'>;
        /** response delay */
        timingCueResponseDelay: string;
        /** silences over 2 s */
        timingCueSilence: string;
        /** overlaps */
        timingCueOverlap: string;
        /** transcribed on device */
        processedOnDevice: string;
        /** audio destroyed */
        audioDestroyed: string;
        /** Whose voice is this? */
        progressConfirmVoice: string;
        /** Analysis in progress */
        progressRunning: string;
        /** Resumes on charge */
        progressWaitingForCharge: string;
        /** Analysis paused */
        progressPaused: string;
        /** resumes automatically */
        progressPausedDetail: string;
        /** voice and summary remain */
        progressRemainingBoth: string;
        /** summary remains */
        progressRemainingSummary: string;
        /** voice remains */
        progressRemainingVoice: string;
        /** Transcription · {percent}% */
        progressTranscriptionPhase: RequiredParams<'percent'>;
        /** readable in about {minutes} min */
        progressReadableIn: RequiredParams<'minutes'>;
        /** Encounter readable · summary in progress · {percent}% */
        progressSummaryPhase: RequiredParams<'percent'>;
        /** about {minutes} min left */
        progressMinutesLeft: RequiredParams<'minutes'>;
        /** not ready yet */
        tabNotReady: string;
        /** Interrupted recording — the audio recovered up to the interruption was transcribed. */
        recoveredRecordingNotice: string;
        /** No speech detected */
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
        /** 1 turn */
        talkTurnOne: string;
        /** {hours} h {minutes} */
        durationHours: RequiredParams<'hours' | 'minutes'>;
    };
    voiceTab: {
        /** 1 voice change */
        bannerOne: string;
        /** {count} voice changes */
        bannerMany: RequiredParams<'count'>;
        /** Compared with their usual encounters */
        headlineContext: string;
        /** {first}, and {second}. */
        headlineTwo: RequiredParams<'first' | 'second'>;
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
        figureLabel: RequiredParams<'usual' | 'unit' | 'value'>;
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
        /** Voice quality */
        aspectVoiceQuality: string;
        /** Speech rate */
        aspectPace: string;
        /** Long pauses */
        aspectPauses: string;
        /** The voice analysis is not available yet. */
        unavailableTitle: string;
        /** It shows once the encounter is processed on the device. */
        unavailableBody: string;
        /** Their voice is being measured. */
        processingTitle: string;
        /** It will appear here. The transcript is already readable. */
        processingBody: string;
        /** Their voice matches their usual encounters. */
        stableTitle: string;
        /** Pitch, rate, pauses and voice quality within their usual range. */
        stableBody: string;
        /** Their usual voice is still being learned. */
        buildingTitle: string;
        /** {current} of {total} encounters */
        buildingProgress: RequiredParams<'current' | 'total'>;
        /** This encounter is not compared. */
        notComparableTitle: string;
        /** Comparing it could suggest a change that is not one. */
        notComparableBody: string;
        /** Not enough speech from the subject */
        issueNotEnoughSpeech: string;
        /** Too much background noise */
        issueNoisyRoom: string;
        /** Background noise could not be measured: not enough silence in the encounter */
        issueUnmeasurableNoiseFloor: string;
        /** A different device than usual */
        issueOtherDevice: string;
        /** Measured with a different analysis version */
        issueOutdatedMeasures: string;
        /** Voice */
        detailBack: string;
        /** Today {value} {unit}, usually around {usual} {unit}. */
        detailToday: RequiredParams<'value' | 'unit' | 'usual'>;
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
        range: RequiredParams<'low' | 'high' | 'unit'>;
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
        /** A higher voice */
        headlineMedianPitchUp: string;
        /** A lower voice */
        headlineMedianPitchDown: string;
        /** More varied intonation */
        headlinePitchVariabilityUp: string;
        /** Less varied intonation */
        headlinePitchVariabilityDown: string;
        /** Faster speech */
        headlineArticulationRateUp: string;
        /** Slower speech */
        headlineArticulationRateDown: string;
        /** More long pauses */
        headlineLongPausesUp: string;
        /** Fewer long pauses */
        headlineLongPausesDown: string;
        /** A brighter voice */
        headlineHighFrequencyEnergyRatioUp: string;
        /** A duller voice */
        headlineHighFrequencyEnergyRatioDown: string;
        /** A steadier voice */
        headlineVoicePeriodicityUp: string;
        /** A breathier voice */
        headlineVoicePeriodicityDown: string;
        /** Higher voice */
        titleMedianPitchUp: string;
        /** Lower voice */
        titleMedianPitchDown: string;
        /** More varied intonation */
        titlePitchVariabilityUp: string;
        /** Less varied intonation */
        titlePitchVariabilityDown: string;
        /** Faster speech */
        titleArticulationRateUp: string;
        /** Slower speech */
        titleArticulationRateDown: string;
        /** More long pauses */
        titleLongPausesUp: string;
        /** Fewer long pauses */
        titleLongPausesDown: string;
        /** Brighter voice */
        titleHighFrequencyEnergyRatioUp: string;
        /** Duller voice */
        titleHighFrequencyEnergyRatioDown: string;
        /** Steadier voice */
        titleVoicePeriodicityUp: string;
        /** Breathier voice */
        titleVoicePeriodicityDown: string;
        /** The usual pitch of their voice while speaking. */
        definitionMedianPitch: string;
        /** How much the pitch of their voice varies across their sentences. */
        definitionPitchVariability: string;
        /** Their speaking speed, pauses left out. */
        definitionArticulationRate: string;
        /** A silence of more than 2 seconds in the middle of their speech, counted per minute of speech. Silences between two speakers do not count. */
        definitionLongPauses: string;
        /** The share of high sounds in their voice, independent of microphone volume. */
        definitionHighFrequencyEnergyRatio: string;
        /** How clear and fluent their voice is: a breathy or tired voice scores lower. */
        definitionVoicePeriodicity: string;
        /** See this encounter’s figures */
        measuresShow: string;
        /** Hide the figures */
        measuresHide: string;
        /** Pitch of the voice */
        nameMedianPitch: string;
        /** Pitch variation */
        namePitchVariability: string;
        /** Speech rate */
        nameArticulationRate: string;
        /** Long pauses */
        nameLongPauses: string;
        /** Talk time */
        nameTalkTime: string;
        /** Voice brightness */
        nameHighFrequencyEnergyRatio: string;
        /** Voice steadiness */
        nameVoicePeriodicity: string;
        /** 1 of {total} encounters */
        buildingProgressOne: RequiredParams<'total'>;
        /** It takes {total} well-recorded encounters before the one being read. Nothing to compare yet. */
        buildingFirstBody: RequiredParams<'total'>;
        /** It does not join their habit. */
        notComparableHabit: string;
        /** {first}, and {second} */
        issueJoined: RequiredParams<'first' | 'second'>;
        /** pauses left out */
        noteArticulationRate: string;
        /** more than 2 seconds */
        noteLongPauses: string;
        /** When in the encounter */
        momentsTitle: string;
        /** start */
        momentsStart: string;
        /** end */
        momentsEnd: string;
        /** Timeline of the encounter, from start to end */
        momentsLabel: string;
        /** See the transcript */
        momentsAction: string;
        /** 1 long pause in the encounter. */
        momentsOne: string;
        /** {count} long pauses in the encounter. */
        momentsMany: RequiredParams<'count'>;
        /** {first}. */
        headlineOne: RequiredParams<'first'>;
        /** Compared with their {count} earlier encounters */
        earlierContext: RequiredParams<'count'>;
        /** Their voice matches their earlier encounters. */
        earlierStableTitle: string;
        /** Everything else looks like their earlier encounters. */
        earlierRest: string;
        /** and {count} other differences */
        earlierMoreMany: RequiredParams<'count'>;
        /** Before {usual} {unit}, this encounter {value} {unit} */
        earlierFigureLabel: RequiredParams<'usual' | 'unit' | 'value'>;
        /** What differs */
        differencesSection: string;
        /** As before */
        alikeSection: string;
        /** to confirm */
        toConfirm: string;
        /** 1 more encounter to know their habit */
        habitMissingOne: string;
        /** {count} more encounters to know their habit */
        habitMissingMany: RequiredParams<'count'>;
        /** Figures: their earlier encounters → this one. */
        footnoteEarlierFigures: string;
        /** After {total} well-recorded encounters, Tiro will tell whether the gap is slight, clear or strong. */
        footnoteEarlierLevels: RequiredParams<'total'>;
        /** The {date} encounter does not count: {reason}. */
        setAsideOne: RequiredParams<'date' | 'reason'>;
        /** {count} encounters do not count. The latest, {date}: {reason}. */
        setAsideMany: RequiredParams<'count' | 'date' | 'reason'>;
    };
    voiceHistory: {
        /** Their voice over time */
        open: string;
        /** The voice history could not be loaded. */
        loadFailed: string;
        /** No encounters */
        noSessions: string;
        /** 1 encounter · since {date} */
        sessionsSinceOne: RequiredParams<'date'>;
        /** {count} encounters · since {date} */
        sessionsSinceMany: RequiredParams<'count' | 'date'>;
        /** Encounter by encounter */
        sessionsSection: string;
        /** {name} over their encounters */
        chartLabel: RequiredParams<'name'>;
        /** The grey band shows their habit. Poorly recorded encounters do not count. */
        bandNote: string;
        /** Their habit: {low} – {high} {unit} */
        habitRange: RequiredParams<'low' | 'high' | 'unit'>;
        /** as usual */
        legendUsual: string;
        /** something changes */
        legendChanged: string;
        /** poorly recorded */
        legendExcluded: string;
        /** this encounter */
        legendCurrent: string;
        /** Their voice stays within their habit. */
        headlineStable: string;
        /** What stays the same, what changes */
        openHint: string;
        /** In their latest encounter */
        contextLatest: string;
        /** In the {date} encounter */
        contextDate: RequiredParams<'date'>;
        /** {first} than in their {count} earlier encounters. */
        headlineEarlierOne: RequiredParams<'first' | 'count'>;
        /** {first} and {second} than in their {count} earlier encounters. */
        headlineEarlierTwo: RequiredParams<'first' | 'second' | 'count'>;
        /** {change} for {count} encounters */
        clauseSinceMany: RequiredParams<'change' | 'count'>;
        /** By aspect of the voice */
        aspectsSection: string;
        /** As before */
        statusAlike: string;
        /** None, as before */
        statusAlikeNone: string;
        /** As usual */
        statusUsual: string;
        /** {change} · to confirm */
        statusDifferent: RequiredParams<'change'>;
        /** {change} · {since} */
        statusChanged: RequiredParams<'change' | 'since'>;
        /** Not compared yet */
        statusNotCompared: string;
        /** Not compared */
        statusSetAside: string;
        /** Not measured */
        statusNotMeasured: string;
        /** close to one another */
        legendEarlier: string;
        /** differs, to confirm */
        legendDifferent: string;
        /** one encounter */
        legendEncounter: string;
        /** {count} encounters: {changed} to notice, {excluded} poorly recorded */
        timelineLabel: RequiredParams<'count' | 'changed' | 'excluded'>;
        /** One dot per encounter, the latest one darker. The band of their habit will show after {total} well-recorded encounters. */
        bandPending: RequiredParams<'total'>;
    };
    sampleContent: {
        /** Sample */
        tag: string;
    };
    encounterNote: {
        /** Your notes */
        title: string;
        /** Write them and keep them with the session */
        hint: string;
        /** Write here */
        placeholder: string;
        /** Saved */
        saved: string;
        /** Compare with the session */
        compare: string;
        /** Saved as you type, encrypted on this phone. Tiro never changes them. */
        footnote: string;
    };
    noteComparison: {
        /** Your notes and the session */
        title: string;
        /** Said in session, not in your notes */
        saidOnly: string;
        /** In your notes, not in the text */
        notedOnly: string;
        /** In both */
        matched: string;
        /** Open in the session */
        open: string;
        /** Add to my notes */
        add: string;
        /** Added to your notes */
        added: string;
        /** An observation or idea of yours does not appear in the transcript. */
        notedOnlyNote: string;
        /** Differences, not oversights: what matters is yours to judge. */
        footnote: string;
        /** The comparison is waiting for the transcript */
        waitingTitle: string;
        /** Your notes are saved. Plug the phone in to start the transcription. */
        waitingBody: string;
        /** Comparing… */
        runningTitle: string;
        /** You can leave this screen. */
        runningBody: string;
        /** Everything is on both sides */
        identicalTitle: string;
        /** No difference between your notes and the transcript. */
        identicalBody: string;
        /** The comparison did not complete */
        failedTitle: string;
        /** Your notes and the session are intact. */
        failedBody: string;
        /** Sample topic */
        sampleTopic: string;
    };
    synthesis: {
        /** Summary on request */
        section: string;
        /** Recently discussed topics */
        recentTitle: string;
        /** Summarise what these passages say about “{query}”. */
        passagesTitle: RequiredParams<'query'>;
        /** Based on the closest passage. */
        basisPassageOne: string;
        /** Based on the {count} closest passages. */
        basisPassageMany: RequiredParams<'count'>;
        /** Based on the summary of their last session. */
        basisSummaryOne: string;
        /** Based on the summaries of their last {count} sessions. */
        basisSummaryMany: RequiredParams<'count'>;
        /** Summarise */
        launch: string;
        /** about a minute */
        duration: string;
        /** Use their summaries instead */
        useSummaries: string;
        /** Use their summaries */
        startFromSummaries: string;
        /** For a broader question, start from their summaries. */
        emptyHint: string;
        /** Preparing the model… */
        preparing: string;
        /** Writing on this phone… */
        writing: string;
        /** The passages stay readable. A new search stops the summary. */
        keepReading: string;
        /** A new search stops the summary. */
        newSearchStops: string;
        /** Taking longer than expected. You can keep reading. */
        slow: string;
        /** Cancel */
        cancel: string;
        /** Summary written by Tiro */
        answerTitle: string;
        /** Sources */
        sources: string;
        /** May contain errors: check the sources. Not saved. */
        disclaimer: string;
        /** A session is being analysed. The summary will be available afterwards. */
        busy: string;
        /** The summary model is not installed. Search works without it. */
        modelMissing: string;
        /** Their sessions have no summary yet. */
        noSummary: string;
        /** The summary did not complete. Your sessions are intact. */
        failed: string;
        /** No answer supported by their sessions. */
        unsupported: string;
        /** Sample sentence, in place of the summary. */
        /** summary */
        summarySource: string;
        /** Recurring themes */
        themes: string;
        /** from {first} to {last} */
        themePeriod: RequiredParams<'first' | 'last'>;
        /** {count} of {total} sessions */
        themeCount: RequiredParams<'count' | 'total'>;
        /** {name}, {count} of {total} sessions */
        themeLabel: RequiredParams<'name' | 'count' | 'total'>;
    };
    patientSearch: {
        /** Search their sessions */
        open: string;
        /** Find what was said, and when */
        openHint: string;
        /** Search their sessions */
        title: string;
        /** 1 session · since {date} */
        subtitleOne: RequiredParams<'date'>;
        /** {count} sessions · since {date} */
        subtitleMany: RequiredParams<'count' | 'date'>;
        /** No sessions */
        subtitleEmpty: string;
        /** A word, a name, a theme */
        placeholder: string;
        /** Clear search */
        clear: string;
        /** Suggestions */
        suggestions: string;
        /** sleep */
        suggestionSleep: string;
        /** work */
        suggestionWork: string;
        /** family */
        suggestionFamily: string;
        /** Everything stays on this phone. */
        privacyNote: string;
        /** Result reading */
        tabs: string;
        /** Passages */
        tabPassages: string;
        /** Over time */
        tabEvolution: string;
        /** Preparing search… */
        preparing: string;
        /** Searching 1 of {total} sessions */
        partialOne: RequiredParams<'total'>;
        /** Searching {ready} of {total} sessions */
        partialMany: RequiredParams<'ready' | 'total'>;
        /** No close passage */
        emptyTitle: string;
        /** Try a shorter word or a name. */
        emptyBody: string;
        /** The search did not complete */
        failureTitle: string;
        /** Your sessions are intact. */
        failureBody: string;
        /** Search unavailable right now */
        modelUnavailableTitle: string;
        /** The search model is not installed on this phone yet. */
        modelUnavailableBody: string;
        /** See the models */
        openModels: string;
        /** 1 passage */
        nbPassagesOne: string;
        /** {count} passages */
        nbPassagesMany: RequiredParams<'count'>;
        /** 1 session */
        nbEncountersOne: string;
        /** {count} sessions */
        nbEncountersMany: RequiredParams<'count'>;
        /** {passages} in {encounters} */
        passageSummary: RequiredParams<'passages' | 'encounters'>;
        /** The {count} closest passages */
        closestPassages: RequiredParams<'count'>;
        /** Exact word */
        exactMatch: string;
        /** Close meaning */
        nearMeaning: string;
        /** “{text}” */
        quote: RequiredParams<'text'>;
        /** {speaker}: “{text}” */
        voicedQuote: RequiredParams<'speaker' | 'text'>;
        /** Read more */
        readMore: string;
        /** Open at {time} */
        openAt: RequiredParams<'time'>;
        /** See the other passage */
        seeOtherPassageOne: string;
        /** See the other {count} passages */
        seeOtherPassages: RequiredParams<'count'>;
        /** On {date}. */
        periodSingle: RequiredParams<'date'>;
        /** From {first} to {last}. */
        periodRange: RequiredParams<'first' | 'last'>;
        /** 1 of {total} sessions */
        evolutionTitleOne: RequiredParams<'total'>;
        /** {present} of {total} sessions */
        evolutionTitleMany: RequiredParams<'present' | 'total'>;
        /** First mention on {first}, last on {last}. */
        firstLastMention: RequiredParams<'first' | 'last'>;
        /** Mention on {date}. */
        singleMention: RequiredParams<'date'>;
        /** From {first} to {last} */
        absentRange: RequiredParams<'first' | 'last'>;
        /** no close passage */
        absentOne: string;
        /** no close passage ({count} sessions) */
        absentMany: RequiredParams<'count'>;
        /** Session not ready yet */
        notReady: string;
        /** See the {count} passages */
        seePassages: RequiredParams<'count'>;
    };
    scenario: {
        /** Scenario pack */
        settingsEntry: string;
        /** Pack loader */
        title: string;
        /** Loads a local pack, guest by guest, through the real pipeline. */
        subtitle: string;
        /** No pack found */
        missingPackTitle: string;
        /** Push a pack into {directory}, then try again. */
        missingPackBody: RequiredParams<'directory'>;
        /** adb push <packDir> {directory}/ */
        installCommand: RequiredParams<'directory'>;
        /** Try again */
        reload: string;
        /** Reset scenario data */
        resetData: string;
        /** 1 session · on {date} */
        guestSessionsOne: RequiredParams<'date'>;
        /** {count} sessions · from {first} to {last} */
        guestSessionsMany: RequiredParams<'count' | 'first' | 'last'>;
        /** Ingest this guest · {count} sessions */
        ingestGuest: RequiredParams<'count'>;
        /** Ingest this guest · 1 session */
        ingestGuestOne: string;
        /** Done */
        guestDone: string;
        /** Ingest everything */
        ingestAll: string;
        /** Pause after this session */
        pause: string;
        /** Resume */
        resume: string;
        /** Paused between two sessions */
        pausedNotice: string;
        /** Ingestion complete */
        doneNotice: string;
        /** Therapist voice enrolled */
        therapistEnrolled: string;
        /** Enrolling the therapist voice… */
        therapistEnrolling: string;
        /** Therapist voice not enrolled */
        therapistNotEnrolled: string;
        /** Enroll from the pack sample */
        enrollTherapist: string;
        /** {guest} · session {index} of {total} */
        progressSession: RequiredParams<'guest' | 'index' | 'total'>;
        /** Elapsed: {elapsed} */
        progressElapsed: RequiredParams<'elapsed'>;
        /** Failure: {message} */
        failure: RequiredParams<'message'>;
        /** Sessions are encrypted into the vault and processed by the real step queue. */
        note: string;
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
        /** Retry */
        retry: () => LocalizedString;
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
        /** Unlock with Face ID */
        withFaceId: () => LocalizedString;
        /** Unlock with Touch ID */
        withTouchId: () => LocalizedString;
        /** Unlock with biometrics */
        withBiometrics: () => LocalizedString;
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
        biometryTitle: () => LocalizedString;
        /** Cancel */
        biometryCancel: () => LocalizedString;
        /** Biometric unlock is unavailable. Enter your master password. */
        errorBiometryUnavailable: () => LocalizedString;
        /** Still failing? Reset the vault… */
        openVaultRecovery: () => LocalizedString;
        /** Forgot password? */
        forgotPassword: () => LocalizedString;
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
        /** The vault will not open */
        wontOpenTitle: () => LocalizedString;
        /** Tiro cannot open your sessions. Try again first: nothing has been erased. */
        wontOpenMessage: () => LocalizedString;
        /** Try again */
        retry: () => LocalizedString;
        /** Reset the vault… */
        resetVault: () => LocalizedString;
        /** Transcripts, summaries, subjects and voice measurements will be lost. Tiro keeps no copy anywhere else. */
        confirmWontOpenBody: () => LocalizedString;
        /** Keep my sessions */
        confirmKeep: () => LocalizedString;
        /** Erase everything permanently */
        confirmEraseAll: () => LocalizedString;
        /** Erase all your sessions? */
        confirmWontOpenTitle: () => LocalizedString;
        /** Resetting deletes the vault and everything in it, then restarts the setup from the beginning. */
        confirmWontOpenMessage: () => LocalizedString;
    };
    kitRecovery: {
        /** Reopen with your kit */
        codeTitle: () => LocalizedString;
        /** Enter the recovery code printed on your kit. */
        codeSubtitle: () => LocalizedString;
        /** 12 characters, without I, O, 0 or 1. Case and dashes do not matter. */
        codeHint: () => LocalizedString;
        /** The code is checked on this phone. Nothing is sent. */
        codeFootnote: () => LocalizedString;
        /** Continue */
        continue: () => LocalizedString;
        /** I don't have my kit */
        missingLink: () => LocalizedString;
        /** Checking the code… */
        verifyingTitle: () => LocalizedString;
        /** A few seconds. */
        verifyingBody: () => LocalizedString;
        /** This code does not open this vault */
        codeRefusedTitle: () => LocalizedString;
        /** Read each group again. The kit from another phone, or from a reset vault, does not work here. */
        codeRefusedBody: () => LocalizedString;
        /** This phone cannot check the code */
        codeUnreadableTitle: () => LocalizedString;
        /** The problem comes from the phone, not your code. Nothing has been erased. */
        codeUnreadableBody: () => LocalizedString;
        /** Choose a new password */
        newPasswordTitle: () => LocalizedString;
        /** It replaces the one you forgot. */
        newPasswordSubtitle: () => LocalizedString;
        /** Code accepted. Your sessions are intact. */
        codeAccepted: () => LocalizedString;
        /** New master password */
        newPasswordLabel: () => LocalizedString;
        /** Confirmation */
        confirmationLabel: () => LocalizedString;
        /** Save and open */
        saveAndOpen: () => LocalizedString;
        /** Your kit stays valid, with the same code. Put it somewhere safe again. */
        kitStaysValid: () => LocalizedString;
        /** Password must be at least 8 characters. */
        passwordTooShort: () => LocalizedString;
        /** Passwords do not match. */
        passwordMismatch: () => LocalizedString;
        /** The password was not saved */
        passwordNotSavedTitle: () => LocalizedString;
        /** Your sessions are intact and your code still works. */
        passwordNotSavedBody: () => LocalizedString;
        /** Don't have your kit? */
        missingTitle: () => LocalizedString;
        /** Without your password or your kit, nobody can reopen your sessions. Not even Tiro. */
        missingBody: () => LocalizedString;
        /** Where to look */
        whereTitle: () => LocalizedString;
        /** A printed sheet */
        wherePrinted: () => LocalizedString;
        /** A PDF, on a computer or online */
        wherePdf: () => LocalizedString;
        /** A code saved in a password manager */
        whereManager: () => LocalizedString;
        /** Enter the code */
        enterCode: () => LocalizedString;
        /** Try a password again */
        retryPassword: () => LocalizedString;
        /** As a last resort, you can start over with an empty vault. Your sessions will be erased. */
        resetWarning: () => LocalizedString;
        /** Reset the vault… */
        resetVault: () => LocalizedString;
        /** Password */
        backToPassword: () => LocalizedString;
        /** Kit code */
        backToCode: () => LocalizedString;
    };

    incompatible: {
        /** This phone cannot run Tiro */
        title: () => LocalizedString;
        /** Transcription runs entirely on the device. It needs a recent phone. */
        subtitle: () => LocalizedString;
        /** Memory */
        memory: () => LocalizedString;
        /** System */
        system: () => LocalizedString;
        /** Processor */
        processor: () => LocalizedString;
        /** {size} GB */
        gigabytes: (arg: { size: unknown }) => LocalizedString;
        /** {os} {version}+ */
        systemRequired: (arg: { os: unknown; version: unknown }) => LocalizedString;
        /** 64-bit */
        processorRequired: () => LocalizedString;
        /** Unknown */
        unknown: () => LocalizedString;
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
        /** {value} required */
        requiredValue: (arg: { value: unknown }) => LocalizedString;
        /** {value} · ok */
        met: (arg: { value: unknown }) => LocalizedString;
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
    };

    vault: {
        /** Step {current} · Your vault */
        step: (arg: { current: unknown }) => LocalizedString;
        /** Step {current} of {total} */
        progress: (arg: { current: unknown; total: unknown }) => LocalizedString;
        /** Create your vault */
        title: () => LocalizedString;
        /** Used to protect your encounters. Stays on this phone. */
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
        /** Installing the models */
        title: () => LocalizedString;
        /** Downloaded once. Afterwards everything works offline. */
        subtitle: () => LocalizedString;
        /** Voice detection */
        voiceDetection: () => LocalizedString;
        /** Voice recognition */
        voiceRecognition: () => LocalizedString;
        /** Transcription */
        transcription: () => LocalizedString;
        /** Mini summary */
        summary: () => LocalizedString;
        /** Ready */
        ready: () => LocalizedString;
        /** Waiting */
        waiting: () => LocalizedString;
        /** Failed */
        failed: () => LocalizedString;
        /** Retry */
        retry: () => LocalizedString;
        /** {percent}% */
        percent: (arg: { percent: unknown }) => LocalizedString;
        /** On Wi-Fi · {downloaded} of {total} */
        wifiProgress: (arg: { downloaded: unknown; total: unknown }) => LocalizedString;
        /** You can start recording once the installation is finished. It continues if you leave this page. */
        recordNote: () => LocalizedString;
        /** The models could not be loaded. Check the connection and try again. */
        loadFailed: () => LocalizedString;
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
        /** All encounters */
        allEncounters: () => LocalizedString;
        /** Running · {percent}% */
        running: (arg: { percent: unknown }) => LocalizedString;
        /** Paused · {percent}% */
        paused: (arg: { percent: unknown }) => LocalizedString;
        /** {count} waiting */
        waiting: (arg: { count: unknown }) => LocalizedString;
        /** At next charge */
        nextCharge: () => LocalizedString;
        /** Queued */
        queued: () => LocalizedString;
        /** Recent */
        recent: () => LocalizedString;
        recentDateFormat: () => LocalizedString;
        recentDateFormatOtherYear: () => LocalizedString;
        /** Your encounters will appear here once recorded. */
        empty: () => LocalizedString;
        /** {downloaded} of {total} */
        installPanelProgress: (arg: { downloaded: unknown; total: unknown }) => LocalizedString;
        /** The models are not installed */
        installPanelNotInstalledTitle: () => LocalizedString;
        /** {total} to download, just once, on Wi-Fi. */
        installPanelNotInstalledDetail: (arg: { total: unknown }) => LocalizedString;
        /** Install */
        installPanelInstall: () => LocalizedString;
        /** Installation paused */
        installPanelPausedTitle: () => LocalizedString;
        /** {downloaded} of {total}. It will resume when the network returns. */
        installPanelPausedDetail: (arg: { downloaded: unknown; total: unknown }) => LocalizedString;
        /** It will resume when the network returns. */
        installPanelPausedDetailUnknown: () => LocalizedString;
        /** The installation did not complete */
        installPanelFailedTitle: () => LocalizedString;
        /** What is already downloaded is kept. */
        installPanelFailedDetail: () => LocalizedString;
        /** Almost ready to record */
        recordBlockedInstallingTitle: () => LocalizedString;
        /** As soon as the installation is finished. */
        recordBlockedInstallingDetail: () => LocalizedString;
        /** Not ready to record yet */
        recordBlockedNotInstalledTitle: () => LocalizedString;
        /** Install the models first. */
        recordBlockedNotInstalledDetail: () => LocalizedString;
        /** Restart the installation. */
        recordBlockedFailedDetail: () => LocalizedString;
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
        /** Transcript, voice and mini summary. */
        emptyReadBody: () => LocalizedString;
        /** {count} out of habit */
        outOfHabit: (arg: { count: unknown }) => LocalizedString;
        /** analysis in progress */
        analysisInProgress: () => LocalizedString;
        /** {size} GB free */
        freeSpace: (arg: { size: unknown }) => LocalizedString;
    };
    homePatientCard: {
        /** New subject to identify */
        newVoiceTitle: () => LocalizedString;
        /** The closest is {name}, without certainty. */
        newVoiceClosest: (arg: { name: unknown }) => LocalizedString;
        /** Identify */
        identify: () => LocalizedString;
        /** Give this subject a name */
        nameTitle: () => LocalizedString;
        /** Name */
        name: () => LocalizedString;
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
        /** Tiro recognises the subject during analysis. A new voice creates a new subject. */
        autoHint: () => LocalizedString;
        /** Battery {percent} % */
        battery: (arg: { percent: unknown }) => LocalizedString;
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
        /** Last encounter: {date} · {encounters} */
        lastEncounter: (arg: { date: unknown; encounters: unknown }) => LocalizedString;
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
        /** Microphone access is required to record the encounter. */
        permissionDenied: () => LocalizedString;
        /** Open settings */
        openSettings: () => LocalizedString;
        /** Listening */
        listeningTitle: () => LocalizedString;
        /** Nobody is speaking right now. */
        listeningText: () => LocalizedString;
        /** A little quiet */
        weakTitle: () => LocalizedString;
        /** Recording continues. Moving the phone closer may help. */
        weakText: () => LocalizedString;
        /** Good level */
        idealTitle: () => LocalizedString;
        /** A little loud */
        strongTitle: () => LocalizedString;
        /** Recording continues. Moving the phone a little further away may help. */
        strongText: () => LocalizedString;
        /** Paused */
        pausedTitle: () => LocalizedString;
        /** Nothing is being recorded. */
        pausedText: () => LocalizedString;
        /** quiet */
        scaleWeak: () => LocalizedString;
        /** good */
        scaleIdeal: () => LocalizedString;
        /** loud */
        scaleStrong: () => LocalizedString;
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
        /** On battery · transcription active */
        activeOnBattery: () => LocalizedString;
        /** Waiting */
        queued: () => LocalizedString;
        /** Transcription starts automatically. */
        queuedDetail: () => LocalizedString;
        /** Waiting for charging */
        waitingForCharge: () => LocalizedString;
        /** Plug the phone in to start transcription. */
        waitingForChargeDetail: () => LocalizedString;
        /** Paused · phone too hot */
        coolingDown: () => LocalizedString;
        /** Resumes automatically once cooled. */
        coolingDownDetail: () => LocalizedString;
        /** Paused · last pass failed */
        retrying: () => LocalizedString;
        /** Automatic retry. */
        retryingDetail: () => LocalizedString;
        /** Waiting */
        title: () => LocalizedString;
        /** Charging · transcription active */
        charging: () => LocalizedString;
        /** Decrypt */
        decrypt: () => LocalizedString;
        /** Voice */
        voice: () => LocalizedString;
        /** Text */
        text: () => LocalizedString;
        /** Speakers */
        speakers: () => LocalizedString;
        /** Voice measurement */
        voiceMeasurement: () => LocalizedString;
        /** {stage} · {percent}% */
        runningDetail: (arg: { stage: unknown; percent: unknown }) => LocalizedString;
        /** pending */
        pending: () => LocalizedString;
        /** Interrupted at {percent}% */
        interrupted: (arg: { percent: unknown }) => LocalizedString;
        /** Resume */
        resume: () => LocalizedString;
        /** readable */
        readableInline: () => LocalizedString;
        /** Encrypted audio is destroyed as soon as the analysis no longer needs it. No copy remains. */
        destroyed: () => LocalizedString;
        /** No encounter waiting. */
        empty: () => LocalizedString;
        /** After the running encounter */
        afterRunning: () => LocalizedString;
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
        /** The encounter could not be loaded. */
        loadFailed: () => LocalizedString;
        /** Encounter */
        back: () => LocalizedString;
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
        /** Subject recognised */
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
        /** Who is it? */
        unknownBodyNoCandidate: () => LocalizedString;
        /** New subject */
        newPatient: () => LocalizedString;
        /** It is {name} */
        itIs: (arg: { name: unknown }) => LocalizedString;
        /** Other subject… */
        other: () => LocalizedString;
        /** Choose a subject… */
        choosePatient: () => LocalizedString;
        /** Recognition compares the voice print, never the content. You can correct it later from the encounter. */
        footnote: () => LocalizedString;
        /** Identify and name */
        identify: () => LocalizedString;
        /** Read the transcript */
        readTranscript: () => LocalizedString;
        /** In progress */
        voiceMeasurementRunning: () => LocalizedString;
        /** As soon as the voice is measured */
        destroyedWaiting: () => LocalizedString;
    };
    patientIdentification: {
        /** Identify the voice */
        title: () => LocalizedString;
        /** The encounter could not be loaded. */
        loadFailed: () => LocalizedString;
        /** The mini summary has not been requested for this encounter yet. */
        summaryMissing: () => LocalizedString;
        /** Whose voice is this? */
        associationTitle: () => LocalizedString;
        /** It is {name} */
        itIs: (arg: { name: unknown }) => LocalizedString;
        /** Choose another subject… */
        chooseOther: () => LocalizedString;
        /** None of these voices */
        noneOfThem: () => LocalizedString;
        /** Subjects */
        selectorTitle: () => LocalizedString;
        /** Search a subject */
        searchPlaceholder: () => LocalizedString;
        /** The encounter could not be associated. Nothing changed: try again. */
        associateFailed: () => LocalizedString;
        /** A name for this subject */
        nameTitle: () => LocalizedString;
        /** Currently “{name}” */
        nameHint: (arg: { name: unknown }) => LocalizedString;
        /** Looking for three names… You can already write yours. */
        namesLoading: () => LocalizedString;
        /** Suggest other names */
        regenerate: () => LocalizedString;
        /** An image, never a real name */
        freeNamePlaceholder: () => LocalizedString;
        /** Use “{name}” */
        useName: (arg: { name: unknown }) => LocalizedString;
        /** Keep “{name}” */
        keep: (arg: { name: unknown }) => LocalizedString;
        /** The name could not be saved. Try again. */
        saveFailed: () => LocalizedString;
        /** The subject could not be confirmed. Try again. */
        confirmFailed: () => LocalizedString;
        /** What was said */
        said: () => LocalizedString;
        /** The closest is {name}, without certainty. */
        closest: (arg: { name: unknown }) => LocalizedString;
        /** Choose a subject… */
        chooseAny: () => LocalizedString;
        /** It is a new subject */
        newPatient: () => LocalizedString;
        /** Recognition compares the voiceprint, never the content. */
        footnote: () => LocalizedString;
        /** Or write your own */
        freeNameLabel: () => LocalizedString;
        /** Write a name */
        freeNameAlone: () => LocalizedString;
        /** Use this name */
        useAny: () => LocalizedString;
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
        /** Metadata (model, duration) */
        metadata: () => LocalizedString;
        /** Sharing failed. Try again. */
        shareFailed: () => LocalizedString;
        /** Sharing is not available on this device. */
        shareUnavailable: () => LocalizedString;
        /** The encounter could not be loaded. */
        loadFailed: () => LocalizedString;
        /** Share… */
        share: () => LocalizedString;
        /** The file is created on the device, then handed to the app you choose. */
        footnote: () => LocalizedString;
    };
    exportDocument: {
        /** Transcript */
        transcript: () => LocalizedString;
        /** Summary */
        summary: () => LocalizedString;
        /** Metadata */
        metadata: () => LocalizedString;
        /** D MMMM YYYY */
        dateFormat: () => LocalizedString;
        /** Date: {value} */
        date: (arg: { value: unknown }) => LocalizedString;
        /** Duration: {value} */
        duration: (arg: { value: unknown }) => LocalizedString;
        /** Model: {value} */
        model: (arg: { value: unknown }) => LocalizedString;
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
        /** New voice to confirm */
        newVoice: () => LocalizedString;
        /** MMM D */
        dateFormat: () => LocalizedString;
        /** MMM D, YYYY */
        dateFormatWithYear: () => LocalizedString;
    };
    patientSheet: {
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
        /** The subject sheet could not be loaded. */
        loadFailed: () => LocalizedString;
        /** Name this subject */
        namePatient: () => LocalizedString;
        /** A symbolic name, never an identity. */
        namePatientHint: () => LocalizedString;
        /** Every {count} days */
        rhythmDays: (arg: { count: unknown }) => LocalizedString;
        /** Every day */
        rhythmDay: () => LocalizedString;
        /** {count} encounters since {month} */
        sinceMany: (arg: { count: unknown; month: unknown }) => LocalizedString;
        /** 1 encounter in {month} */
        sinceOne: (arg: { month: unknown }) => LocalizedString;
        /** {since} · about every {count} days */
        sinceRhythmDays: (arg: { since: unknown; count: unknown }) => LocalizedString;
        /** {since} · about every day */
        sinceRhythmDay: (arg: { since: unknown }) => LocalizedString;
        /** MMMM */
        monthFormat: () => LocalizedString;
        /** MMMM YYYY */
        monthYearFormat: () => LocalizedString;
        /** dddd D MMM */
        lastFormat: () => LocalizedString;
        /** dddd D MMM YYYY */
        lastYearFormat: () => LocalizedString;
        /** ddd D MMM */
        rowFormat: () => LocalizedString;
        /** ddd D MMM YYYY */
        rowYearFormat: () => LocalizedString;
        /** {duration} · {count} days before */
        daysBefore: (arg: { duration: unknown; count: unknown }) => LocalizedString;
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
        /** Used to protect your vault. Stays on this phone. */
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
        /** In every case, the encrypted audio is destroyed as soon as the analysis no longer needs it. */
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
        /** Subject */
        defaultPatientName: () => LocalizedString;
        /** {nb} min */
        durationMinutes: (arg: { nb: unknown }) => LocalizedString;
        /** Speaking time */
        talkSection: () => LocalizedString;
        /** {nb} turns */
        talkTurns: (arg: { nb: unknown }) => LocalizedString;
        /** {percent}% */
        talkShare: (arg: { percent: unknown }) => LocalizedString;
        /** dddd D MMM · HH:mm */
        titleFormat: () => LocalizedString;
        /** View */
        tabsLabel: () => LocalizedString;
        /** Transcript */
        tabTranscript: () => LocalizedString;
        /** Voice */
        tabVoice: () => LocalizedString;
        /** Summary */
        tabSummary: () => LocalizedString;
        /** Summary being prepared */
        summaryPreparingTitle: () => LocalizedString;
        /** It will appear here in full. The transcript is already readable. */
        summaryPreparingBody: () => LocalizedString;
        /** Summary at the next charge */
        summaryWaitingTitle: () => LocalizedString;
        /** Tiro prepares it while the phone is charging. */
        summaryWaitingBody: () => LocalizedString;
        /** Prepare it now */
        summaryWaitingAction: () => LocalizedString;
        /** No summary yet */
        summaryOnDemandTitle: () => LocalizedString;
        /** Tiro can write it on this phone, from the transcript. */
        summaryOnDemandBody: () => LocalizedString;
        /** Prepare the summary */
        summaryOnDemandAction: () => LocalizedString;
        /** The summary did not complete */
        summaryFailedTitle: () => LocalizedString;
        /** The transcript is intact. */
        summaryFailedBody: () => LocalizedString;
        /** Try again */
        summaryFailedAction: () => LocalizedString;
        /** No summary for this encounter */
        summaryNothingTitle: () => LocalizedString;
        /** No speech was detected. */
        summaryNothingNoSpeechBody: () => LocalizedString;
        /** Written by Tiro on this phone, from the transcript. It may contain errors. */
        summaryOrigin: () => LocalizedString;
        /** The encounter could not be loaded. */
        loadFailed: () => LocalizedString;
        /** This encounter no longer exists. */
        gone: () => LocalizedString;
        /** Open the subject profile */
        openPatientLabel: () => LocalizedString;
        /** Timing cues: {cues}. */
        timingNote: (arg: { cues: unknown }) => LocalizedString;
        /** response delay */
        timingCueResponseDelay: () => LocalizedString;
        /** silences over 2 s */
        timingCueSilence: () => LocalizedString;
        /** overlaps */
        timingCueOverlap: () => LocalizedString;
        /** transcribed on device */
        processedOnDevice: () => LocalizedString;
        /** audio destroyed */
        audioDestroyed: () => LocalizedString;
        /** Whose voice is this? */
        progressConfirmVoice: () => LocalizedString;
        /** Analysis in progress */
        progressRunning: () => LocalizedString;
        /** Resumes on charge */
        progressWaitingForCharge: () => LocalizedString;
        /** Analysis paused */
        progressPaused: () => LocalizedString;
        /** resumes automatically */
        progressPausedDetail: () => LocalizedString;
        /** voice and summary remain */
        progressRemainingBoth: () => LocalizedString;
        /** summary remains */
        progressRemainingSummary: () => LocalizedString;
        /** voice remains */
        progressRemainingVoice: () => LocalizedString;
        /** Transcription · {percent}% */
        progressTranscriptionPhase: (arg: { percent: unknown }) => LocalizedString;
        /** readable in about {minutes} min */
        progressReadableIn: (arg: { minutes: unknown }) => LocalizedString;
        /** Encounter readable · summary in progress · {percent}% */
        progressSummaryPhase: (arg: { percent: unknown }) => LocalizedString;
        /** about {minutes} min left */
        progressMinutesLeft: (arg: { minutes: unknown }) => LocalizedString;
        /** not ready yet */
        tabNotReady: () => LocalizedString;
        /** Interrupted recording — the audio recovered up to the interruption was transcribed. */
        recoveredRecordingNotice: () => LocalizedString;
        /** No speech detected */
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
        /** 1 turn */
        talkTurnOne: () => LocalizedString;
        /** {hours} h {minutes} */
        durationHours: (arg: { hours: unknown; minutes: unknown }) => LocalizedString;
    };
    voiceTab: {
        /** 1 voice change */
        bannerOne: () => LocalizedString;
        /** {count} voice changes */
        bannerMany: (arg: { count: unknown }) => LocalizedString;
        /** Compared with their usual encounters */
        headlineContext: () => LocalizedString;
        /** {first}, and {second}. */
        headlineTwo: (arg: { first: unknown; second: unknown }) => LocalizedString;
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
        figureLabel: (arg: { usual: unknown; unit: unknown; value: unknown }) => LocalizedString;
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
        /** Voice quality */
        aspectVoiceQuality: () => LocalizedString;
        /** Speech rate */
        aspectPace: () => LocalizedString;
        /** Long pauses */
        aspectPauses: () => LocalizedString;
        /** The voice analysis is not available yet. */
        unavailableTitle: () => LocalizedString;
        /** It shows once the encounter is processed on the device. */
        unavailableBody: () => LocalizedString;
        /** Their voice is being measured. */
        processingTitle: () => LocalizedString;
        /** It will appear here. The transcript is already readable. */
        processingBody: () => LocalizedString;
        /** Their voice matches their usual encounters. */
        stableTitle: () => LocalizedString;
        /** Pitch, rate, pauses and voice quality within their usual range. */
        stableBody: () => LocalizedString;
        /** Their usual voice is still being learned. */
        buildingTitle: () => LocalizedString;
        /** {current} of {total} encounters */
        buildingProgress: (arg: { current: unknown; total: unknown }) => LocalizedString;
        /** This encounter is not compared. */
        notComparableTitle: () => LocalizedString;
        /** Comparing it could suggest a change that is not one. */
        notComparableBody: () => LocalizedString;
        /** Not enough speech from the subject */
        issueNotEnoughSpeech: () => LocalizedString;
        /** Too much background noise */
        issueNoisyRoom: () => LocalizedString;
        /** Background noise could not be measured: not enough silence in the encounter */
        issueUnmeasurableNoiseFloor: () => LocalizedString;
        /** A different device than usual */
        issueOtherDevice: () => LocalizedString;
        /** Measured with a different analysis version */
        issueOutdatedMeasures: () => LocalizedString;
        /** Voice */
        detailBack: () => LocalizedString;
        /** Today {value} {unit}, usually around {usual} {unit}. */
        detailToday: (arg: { value: unknown; unit: unknown; usual: unknown }) => LocalizedString;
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
        range: (arg: { low: unknown; high: unknown; unit: unknown }) => LocalizedString;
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
        /** A higher voice */
        headlineMedianPitchUp: () => LocalizedString;
        /** A lower voice */
        headlineMedianPitchDown: () => LocalizedString;
        /** More varied intonation */
        headlinePitchVariabilityUp: () => LocalizedString;
        /** Less varied intonation */
        headlinePitchVariabilityDown: () => LocalizedString;
        /** Faster speech */
        headlineArticulationRateUp: () => LocalizedString;
        /** Slower speech */
        headlineArticulationRateDown: () => LocalizedString;
        /** More long pauses */
        headlineLongPausesUp: () => LocalizedString;
        /** Fewer long pauses */
        headlineLongPausesDown: () => LocalizedString;
        /** A brighter voice */
        headlineHighFrequencyEnergyRatioUp: () => LocalizedString;
        /** A duller voice */
        headlineHighFrequencyEnergyRatioDown: () => LocalizedString;
        /** A steadier voice */
        headlineVoicePeriodicityUp: () => LocalizedString;
        /** A breathier voice */
        headlineVoicePeriodicityDown: () => LocalizedString;
        /** Higher voice */
        titleMedianPitchUp: () => LocalizedString;
        /** Lower voice */
        titleMedianPitchDown: () => LocalizedString;
        /** More varied intonation */
        titlePitchVariabilityUp: () => LocalizedString;
        /** Less varied intonation */
        titlePitchVariabilityDown: () => LocalizedString;
        /** Faster speech */
        titleArticulationRateUp: () => LocalizedString;
        /** Slower speech */
        titleArticulationRateDown: () => LocalizedString;
        /** More long pauses */
        titleLongPausesUp: () => LocalizedString;
        /** Fewer long pauses */
        titleLongPausesDown: () => LocalizedString;
        /** Brighter voice */
        titleHighFrequencyEnergyRatioUp: () => LocalizedString;
        /** Duller voice */
        titleHighFrequencyEnergyRatioDown: () => LocalizedString;
        /** Steadier voice */
        titleVoicePeriodicityUp: () => LocalizedString;
        /** Breathier voice */
        titleVoicePeriodicityDown: () => LocalizedString;
        /** The usual pitch of their voice while speaking. */
        definitionMedianPitch: () => LocalizedString;
        /** How much the pitch of their voice varies across their sentences. */
        definitionPitchVariability: () => LocalizedString;
        /** Their speaking speed, pauses left out. */
        definitionArticulationRate: () => LocalizedString;
        /** A silence of more than 2 seconds in the middle of their speech, counted per minute of speech. Silences between two speakers do not count. */
        definitionLongPauses: () => LocalizedString;
        /** The share of high sounds in their voice, independent of microphone volume. */
        definitionHighFrequencyEnergyRatio: () => LocalizedString;
        /** How clear and fluent their voice is: a breathy or tired voice scores lower. */
        definitionVoicePeriodicity: () => LocalizedString;
        /** See this encounter’s figures */
        measuresShow: () => LocalizedString;
        /** Hide the figures */
        measuresHide: () => LocalizedString;
        /** Pitch of the voice */
        nameMedianPitch: () => LocalizedString;
        /** Pitch variation */
        namePitchVariability: () => LocalizedString;
        /** Speech rate */
        nameArticulationRate: () => LocalizedString;
        /** Long pauses */
        nameLongPauses: () => LocalizedString;
        /** Talk time */
        nameTalkTime: () => LocalizedString;
        /** Voice brightness */
        nameHighFrequencyEnergyRatio: () => LocalizedString;
        /** Voice steadiness */
        nameVoicePeriodicity: () => LocalizedString;
        /** 1 of {total} encounters */
        buildingProgressOne: (arg: { total: unknown }) => LocalizedString;
        /** It takes {total} well-recorded encounters before the one being read. Nothing to compare yet. */
        buildingFirstBody: (arg: { total: unknown }) => LocalizedString;
        /** It does not join their habit. */
        notComparableHabit: () => LocalizedString;
        /** {first}, and {second} */
        issueJoined: (arg: { first: unknown; second: unknown }) => LocalizedString;
        /** pauses left out */
        noteArticulationRate: () => LocalizedString;
        /** more than 2 seconds */
        noteLongPauses: () => LocalizedString;
        /** When in the encounter */
        momentsTitle: () => LocalizedString;
        /** start */
        momentsStart: () => LocalizedString;
        /** end */
        momentsEnd: () => LocalizedString;
        /** Timeline of the encounter, from start to end */
        momentsLabel: () => LocalizedString;
        /** See the transcript */
        momentsAction: () => LocalizedString;
        /** 1 long pause in the encounter. */
        momentsOne: () => LocalizedString;
        /** {count} long pauses in the encounter. */
        momentsMany: (arg: { count: unknown }) => LocalizedString;
        /** {first}. */
        headlineOne: (arg: { first: unknown }) => LocalizedString;
        /** Compared with their {count} earlier encounters */
        earlierContext: (arg: { count: unknown }) => LocalizedString;
        /** Their voice matches their earlier encounters. */
        earlierStableTitle: () => LocalizedString;
        /** Everything else looks like their earlier encounters. */
        earlierRest: () => LocalizedString;
        /** and {count} other differences */
        earlierMoreMany: (arg: { count: unknown }) => LocalizedString;
        /** Before {usual} {unit}, this encounter {value} {unit} */
        earlierFigureLabel: (arg: { usual: unknown; unit: unknown; value: unknown }) => LocalizedString;
        /** What differs */
        differencesSection: () => LocalizedString;
        /** As before */
        alikeSection: () => LocalizedString;
        /** to confirm */
        toConfirm: () => LocalizedString;
        /** 1 more encounter to know their habit */
        habitMissingOne: () => LocalizedString;
        /** {count} more encounters to know their habit */
        habitMissingMany: (arg: { count: unknown }) => LocalizedString;
        /** Figures: their earlier encounters → this one. */
        footnoteEarlierFigures: () => LocalizedString;
        /** After {total} well-recorded encounters, Tiro will tell whether the gap is slight, clear or strong. */
        footnoteEarlierLevels: (arg: { total: unknown }) => LocalizedString;
        /** The {date} encounter does not count: {reason}. */
        setAsideOne: (arg: { date: unknown; reason: unknown }) => LocalizedString;
        /** {count} encounters do not count. The latest, {date}: {reason}. */
        setAsideMany: (arg: { count: unknown; date: unknown; reason: unknown }) => LocalizedString;
    };
    voiceHistory: {
        /** Their voice over time */
        open: () => LocalizedString;
        /** The voice history could not be loaded. */
        loadFailed: () => LocalizedString;
        /** No encounters */
        noSessions: () => LocalizedString;
        /** 1 encounter · since {date} */
        sessionsSinceOne: (arg: { date: unknown }) => LocalizedString;
        /** {count} encounters · since {date} */
        sessionsSinceMany: (arg: { count: unknown; date: unknown }) => LocalizedString;
        /** Encounter by encounter */
        sessionsSection: () => LocalizedString;
        /** {name} over their encounters */
        chartLabel: (arg: { name: unknown }) => LocalizedString;
        /** The grey band shows their habit. Poorly recorded encounters do not count. */
        bandNote: () => LocalizedString;
        /** Their habit: {low} – {high} {unit} */
        habitRange: (arg: { low: unknown; high: unknown; unit: unknown }) => LocalizedString;
        /** as usual */
        legendUsual: () => LocalizedString;
        /** something changes */
        legendChanged: () => LocalizedString;
        /** poorly recorded */
        legendExcluded: () => LocalizedString;
        /** this encounter */
        legendCurrent: () => LocalizedString;
        /** Their voice stays within their habit. */
        headlineStable: () => LocalizedString;
        /** What stays the same, what changes */
        openHint: () => LocalizedString;
        /** In their latest encounter */
        contextLatest: () => LocalizedString;
        /** In the {date} encounter */
        contextDate: (arg: { date: unknown }) => LocalizedString;
        /** {first} than in their {count} earlier encounters. */
        headlineEarlierOne: (arg: { first: unknown; count: unknown }) => LocalizedString;
        /** {first} and {second} than in their {count} earlier encounters. */
        headlineEarlierTwo: (arg: { first: unknown; second: unknown; count: unknown }) => LocalizedString;
        /** {change} for {count} encounters */
        clauseSinceMany: (arg: { change: unknown; count: unknown }) => LocalizedString;
        /** By aspect of the voice */
        aspectsSection: () => LocalizedString;
        /** As before */
        statusAlike: () => LocalizedString;
        /** None, as before */
        statusAlikeNone: () => LocalizedString;
        /** As usual */
        statusUsual: () => LocalizedString;
        /** {change} · to confirm */
        statusDifferent: (arg: { change: unknown }) => LocalizedString;
        /** {change} · {since} */
        statusChanged: (arg: { change: unknown; since: unknown }) => LocalizedString;
        /** Not compared yet */
        statusNotCompared: () => LocalizedString;
        /** Not compared */
        statusSetAside: () => LocalizedString;
        /** Not measured */
        statusNotMeasured: () => LocalizedString;
        /** close to one another */
        legendEarlier: () => LocalizedString;
        /** differs, to confirm */
        legendDifferent: () => LocalizedString;
        /** one encounter */
        legendEncounter: () => LocalizedString;
        /** {count} encounters: {changed} to notice, {excluded} poorly recorded */
        timelineLabel: (arg: { count: unknown; changed: unknown; excluded: unknown }) => LocalizedString;
        /** One dot per encounter, the latest one darker. The band of their habit will show after {total} well-recorded encounters. */
        bandPending: (arg: { total: unknown }) => LocalizedString;
    };
    sampleContent: {
        /** Sample */
        tag: () => LocalizedString;
    };
    encounterNote: {
        /** Your notes */
        title: () => LocalizedString;
        /** Write them and keep them with the session */
        hint: () => LocalizedString;
        /** Write here */
        placeholder: () => LocalizedString;
        /** Saved */
        saved: () => LocalizedString;
        /** Compare with the session */
        compare: () => LocalizedString;
        /** Saved as you type, encrypted on this phone. Tiro never changes them. */
        footnote: () => LocalizedString;
    };
    noteComparison: {
        /** Your notes and the session */
        title: () => LocalizedString;
        /** Said in session, not in your notes */
        saidOnly: () => LocalizedString;
        /** In your notes, not in the text */
        notedOnly: () => LocalizedString;
        /** In both */
        matched: () => LocalizedString;
        /** Open in the session */
        open: () => LocalizedString;
        /** Add to my notes */
        add: () => LocalizedString;
        /** Added to your notes */
        added: () => LocalizedString;
        /** An observation or idea of yours does not appear in the transcript. */
        notedOnlyNote: () => LocalizedString;
        /** Differences, not oversights: what matters is yours to judge. */
        footnote: () => LocalizedString;
        /** The comparison is waiting for the transcript */
        waitingTitle: () => LocalizedString;
        /** Your notes are saved. Plug the phone in to start the transcription. */
        waitingBody: () => LocalizedString;
        /** Comparing… */
        runningTitle: () => LocalizedString;
        /** You can leave this screen. */
        runningBody: () => LocalizedString;
        /** Everything is on both sides */
        identicalTitle: () => LocalizedString;
        /** No difference between your notes and the transcript. */
        identicalBody: () => LocalizedString;
        /** The comparison did not complete */
        failedTitle: () => LocalizedString;
        /** Your notes and the session are intact. */
        failedBody: () => LocalizedString;
        /** Sample topic */
        sampleTopic: () => LocalizedString;
    };
    synthesis: {
        /** Summary on request */
        section: () => LocalizedString;
        /** Recently discussed topics */
        recentTitle: () => LocalizedString;
        /** Summarise what these passages say about “{query}”. */
        passagesTitle: (arg: { query: unknown }) => LocalizedString;
        /** Based on the closest passage. */
        basisPassageOne: () => LocalizedString;
        /** Based on the {count} closest passages. */
        basisPassageMany: (arg: { count: unknown }) => LocalizedString;
        /** Based on the summary of their last session. */
        basisSummaryOne: () => LocalizedString;
        /** Based on the summaries of their last {count} sessions. */
        basisSummaryMany: (arg: { count: unknown }) => LocalizedString;
        /** Summarise */
        launch: () => LocalizedString;
        /** about a minute */
        duration: () => LocalizedString;
        /** Use their summaries instead */
        useSummaries: () => LocalizedString;
        /** Use their summaries */
        startFromSummaries: () => LocalizedString;
        /** For a broader question, start from their summaries. */
        emptyHint: () => LocalizedString;
        /** Preparing the model… */
        preparing: () => LocalizedString;
        /** Writing on this phone… */
        writing: () => LocalizedString;
        /** The passages stay readable. A new search stops the summary. */
        keepReading: () => LocalizedString;
        /** A new search stops the summary. */
        newSearchStops: () => LocalizedString;
        /** Taking longer than expected. You can keep reading. */
        slow: () => LocalizedString;
        /** Cancel */
        cancel: () => LocalizedString;
        /** Summary written by Tiro */
        answerTitle: () => LocalizedString;
        /** Sources */
        sources: () => LocalizedString;
        /** May contain errors: check the sources. Not saved. */
        disclaimer: () => LocalizedString;
        /** A session is being analysed. The summary will be available afterwards. */
        busy: () => LocalizedString;
        /** The summary model is not installed. Search works without it. */
        modelMissing: () => LocalizedString;
        /** Their sessions have no summary yet. */
        noSummary: () => LocalizedString;
        /** The summary did not complete. Your sessions are intact. */
        failed: () => LocalizedString;
        /** No answer supported by their sessions. */
        unsupported: () => LocalizedString;
        /** Sample sentence, in place of the summary. */
        /** summary */
        summarySource: () => LocalizedString;
        /** Recurring themes */
        themes: () => LocalizedString;
        /** from {first} to {last} */
        themePeriod: (arg: { first: unknown; last: unknown }) => LocalizedString;
        /** {count} of {total} sessions */
        themeCount: (arg: { count: unknown; total: unknown }) => LocalizedString;
        /** {name}, {count} of {total} sessions */
        themeLabel: (arg: { name: unknown; count: unknown; total: unknown }) => LocalizedString;
    };
    patientSearch: {
        /** Search their sessions */
        open: () => LocalizedString;
        /** Find what was said, and when */
        openHint: () => LocalizedString;
        /** Search their sessions */
        title: () => LocalizedString;
        /** 1 session · since {date} */
        subtitleOne: (arg: { date: unknown }) => LocalizedString;
        /** {count} sessions · since {date} */
        subtitleMany: (arg: { count: unknown; date: unknown }) => LocalizedString;
        /** No sessions */
        subtitleEmpty: () => LocalizedString;
        /** A word, a name, a theme */
        placeholder: () => LocalizedString;
        /** Clear search */
        clear: () => LocalizedString;
        /** Suggestions */
        suggestions: () => LocalizedString;
        /** sleep */
        suggestionSleep: () => LocalizedString;
        /** work */
        suggestionWork: () => LocalizedString;
        /** family */
        suggestionFamily: () => LocalizedString;
        /** Everything stays on this phone. */
        privacyNote: () => LocalizedString;
        /** Result reading */
        tabs: () => LocalizedString;
        /** Passages */
        tabPassages: () => LocalizedString;
        /** Over time */
        tabEvolution: () => LocalizedString;
        /** Preparing search… */
        preparing: () => LocalizedString;
        /** Searching 1 of {total} sessions */
        partialOne: (arg: { total: unknown }) => LocalizedString;
        /** Searching {ready} of {total} sessions */
        partialMany: (arg: { ready: unknown; total: unknown }) => LocalizedString;
        /** No close passage */
        emptyTitle: () => LocalizedString;
        /** Try a shorter word or a name. */
        emptyBody: () => LocalizedString;
        /** The search did not complete */
        failureTitle: () => LocalizedString;
        /** Your sessions are intact. */
        failureBody: () => LocalizedString;
        /** Search unavailable right now */
        modelUnavailableTitle: () => LocalizedString;
        /** The search model is not installed on this phone yet. */
        modelUnavailableBody: () => LocalizedString;
        /** See the models */
        openModels: () => LocalizedString;
        /** 1 passage */
        nbPassagesOne: () => LocalizedString;
        /** {count} passages */
        nbPassagesMany: (arg: { count: unknown }) => LocalizedString;
        /** 1 session */
        nbEncountersOne: () => LocalizedString;
        /** {count} sessions */
        nbEncountersMany: (arg: { count: unknown }) => LocalizedString;
        /** {passages} in {encounters} */
        passageSummary: (arg: { passages: unknown; encounters: unknown }) => LocalizedString;
        /** The {count} closest passages */
        closestPassages: (arg: { count: unknown }) => LocalizedString;
        /** Exact word */
        exactMatch: () => LocalizedString;
        /** Close meaning */
        nearMeaning: () => LocalizedString;
        /** “{text}” */
        quote: (arg: { text: unknown }) => LocalizedString;
        /** {speaker}: “{text}” */
        voicedQuote: (arg: { speaker: unknown; text: unknown }) => LocalizedString;
        /** Read more */
        readMore: () => LocalizedString;
        /** Open at {time} */
        openAt: (arg: { time: unknown }) => LocalizedString;
        /** See the other passage */
        seeOtherPassageOne: () => LocalizedString;
        /** See the other {count} passages */
        seeOtherPassages: (arg: { count: unknown }) => LocalizedString;
        /** On {date}. */
        periodSingle: (arg: { date: unknown }) => LocalizedString;
        /** From {first} to {last}. */
        periodRange: (arg: { first: unknown; last: unknown }) => LocalizedString;
        /** 1 of {total} sessions */
        evolutionTitleOne: (arg: { total: unknown }) => LocalizedString;
        /** {present} of {total} sessions */
        evolutionTitleMany: (arg: { present: unknown; total: unknown }) => LocalizedString;
        /** First mention on {first}, last on {last}. */
        firstLastMention: (arg: { first: unknown; last: unknown }) => LocalizedString;
        /** Mention on {date}. */
        singleMention: (arg: { date: unknown }) => LocalizedString;
        /** From {first} to {last} */
        absentRange: (arg: { first: unknown; last: unknown }) => LocalizedString;
        /** no close passage */
        absentOne: () => LocalizedString;
        /** no close passage ({count} sessions) */
        absentMany: (arg: { count: unknown }) => LocalizedString;
        /** Session not ready yet */
        notReady: () => LocalizedString;
        /** See the {count} passages */
        seePassages: (arg: { count: unknown }) => LocalizedString;
    };
    scenario: {
        /** Scenario pack */
        settingsEntry: () => LocalizedString;
        /** Pack loader */
        title: () => LocalizedString;
        /** Loads a local pack, guest by guest, through the real pipeline. */
        subtitle: () => LocalizedString;
        /** No pack found */
        missingPackTitle: () => LocalizedString;
        /** Push a pack into {directory}, then try again. */
        missingPackBody: (arg: { directory: unknown }) => LocalizedString;
        /** adb push <packDir> {directory}/ */
        installCommand: (arg: { directory: unknown }) => LocalizedString;
        /** Try again */
        reload: () => LocalizedString;
        /** Reset scenario data */
        resetData: () => LocalizedString;
        /** 1 session · on {date} */
        guestSessionsOne: (arg: { date: unknown }) => LocalizedString;
        /** {count} sessions · from {first} to {last} */
        guestSessionsMany: (arg: { count: unknown; first: unknown; last: unknown }) => LocalizedString;
        /** Ingest this guest · {count} sessions */
        ingestGuest: (arg: { count: unknown }) => LocalizedString;
        /** Ingest this guest · 1 session */
        ingestGuestOne: () => LocalizedString;
        /** Done */
        guestDone: () => LocalizedString;
        /** Ingest everything */
        ingestAll: () => LocalizedString;
        /** Pause after this session */
        pause: () => LocalizedString;
        /** Resume */
        resume: () => LocalizedString;
        /** Paused between two sessions */
        pausedNotice: () => LocalizedString;
        /** Ingestion complete */
        doneNotice: () => LocalizedString;
        /** Therapist voice enrolled */
        therapistEnrolled: () => LocalizedString;
        /** Enrolling the therapist voice… */
        therapistEnrolling: () => LocalizedString;
        /** Therapist voice not enrolled */
        therapistNotEnrolled: () => LocalizedString;
        /** Enroll from the pack sample */
        enrollTherapist: () => LocalizedString;
        /** {guest} · session {index} of {total} */
        progressSession: (arg: { guest: unknown; index: unknown; total: unknown }) => LocalizedString;
        /** Elapsed: {elapsed} */
        progressElapsed: (arg: { elapsed: unknown }) => LocalizedString;
        /** Failure: {message} */
        failure: (arg: { message: unknown }) => LocalizedString;
        /** Sessions are encrypted into the vault and processed by the real step queue. */
        note: () => LocalizedString;
    };
};

export type Formatters = Record<string, never>;