import { readFileSync, readdirSync } from 'node:fs';
import { posix } from 'node:path';

/**
 * Folder namespace – a class does not repeat one of its enclosing folders:
 * the folder is the namespace, the class names what it does. A handful of
 * legacy names still do: they are listed as exceptions and may only shrink.
 * Fixing an exception fails the check until it is removed from the list; a
 * new folder repetition fails it right away.
 */

const SOURCE_ROOT = 'src';
const IGNORED_DIRECTORIES = new Set(['src/Api/generated', 'src/DevConsole']);
/** `Value/` collects its parent's values: it is not a namespace. */
const TRANSPARENT_FOLDERS = new Set(['Value']);
const CLASS_DECLARATION = /^export\s+(?:abstract\s+)?class\s+([A-Z][A-Za-z0-9_]*)/gm;

/** Current folder repetitions, as `file -> folder`. Shrink this list, never grow it. */
const NAMESPACE_EXCEPTIONS: readonly string[] = [
    'src/Api/ApiClientRegistry.ts -> Api',
    'src/Database/Database.ts -> Database',
    'src/Database/DatabaseSurvivalProbe.ts -> Database',
    'src/Database/DatabaseWriteQueue.ts -> Database',
    'src/InferenceModel/Asr/AsrEngineSetting.ts -> Asr',
    'src/InferenceModel/Asr/Contract/AsrEngineIdentity.ts -> Asr',
    'src/InferenceModel/Asr/Contract/AsrEngineProfile.ts -> Asr',
    'src/InferenceModel/Asr/Contract/AsrEngineSpec.ts -> Asr',
    'src/InferenceModel/Asr/Contract/AsrTranscription.ts -> Asr',
    'src/InferenceModel/Asr/Contract/AsrTranscriptionReport.ts -> Asr',
    'src/InferenceModel/Asr/Contract/AsrTranscriptionRequest.ts -> Asr',
    'src/InferenceModel/Asr/Parakeet/ParakeetContractReader.ts -> Parakeet',
    'src/InferenceModel/Asr/Parakeet/ParakeetDecoder.ts -> Parakeet',
    'src/InferenceModel/Asr/Parakeet/ParakeetEncoder.ts -> Parakeet',
    'src/InferenceModel/Asr/Parakeet/ParakeetJoint.ts -> Parakeet',
    'src/InferenceModel/Asr/Parakeet/ParakeetModel.ts -> Parakeet',
    'src/InferenceModel/Asr/Parakeet/ParakeetTokenizer.ts -> Parakeet',
    'src/InferenceModel/Asr/Parakeet/ParakeetTranscriber.ts -> Parakeet',
    'src/InferenceModel/Asr/Parakeet/ParakeetUltraEngine.ts -> Parakeet',
    'src/InferenceModel/Asr/Parakeet/Value/ParakeetDecoderWorkspace.ts -> Parakeet',
    'src/InferenceModel/Asr/Parakeet/Value/ParakeetLoadedModel.ts -> Parakeet',
    'src/InferenceModel/Asr/Parakeet/Value/ParakeetModelContract.ts -> Parakeet',
    'src/InferenceModel/Asr/Parakeet/Value/ParakeetUltraSetting.ts -> Parakeet',
    'src/InferenceModel/Asr/Whisper/AsrInputNormalizer.ts -> Asr',
    'src/InferenceModel/Asr/Whisper/AsrWaveformPreparer.ts -> Asr',
    'src/InferenceModel/Asr/Whisper/Value/WhisperLoadedModel.ts -> Whisper',
    'src/InferenceModel/Asr/Whisper/Value/WhisperModelContract.ts -> Whisper',
    'src/InferenceModel/Asr/Whisper/Value/WhisperModelSetting.ts -> Whisper',
    'src/InferenceModel/Asr/Whisper/Value/WhisperTranscriptionResult.ts -> Whisper',
    'src/InferenceModel/Asr/Whisper/WhisperContractReader.ts -> Whisper',
    'src/InferenceModel/Asr/Whisper/WhisperDecoder.ts -> Whisper',
    'src/InferenceModel/Asr/Whisper/WhisperEncoder.ts -> Whisper',
    'src/InferenceModel/Asr/Whisper/WhisperEngine.ts -> Whisper',
    'src/InferenceModel/Asr/Whisper/WhisperModel.ts -> Whisper',
    'src/InferenceModel/Asr/Whisper/WhisperTokenDecoder.ts -> Whisper',
    'src/InferenceModel/Asr/Whisper/WhisperTranscriber.ts -> Whisper',
    'src/InferenceModel/Embedding/EmbeddingConfig.ts -> Embedding',
    'src/InferenceModel/Embedding/EmbeddingModel.ts -> Embedding',
    'src/InferenceModel/Embedding/Value/EmbeddingBundle.ts -> Embedding',
    'src/InferenceModel/ExecuTorch/ExecuTorchBundle.ts -> ExecuTorch',
    'src/InferenceModel/ExecuTorch/ExecuTorchDimension.ts -> ExecuTorch',
    'src/InferenceModel/ExecuTorch/ExecuTorchParameter.ts -> ExecuTorch',
    'src/InferenceModel/ExecuTorch/ExecuTorchProgram.ts -> ExecuTorch',
    'src/InferenceModel/ExecuTorch/ExecuTorchProgramSchema.ts -> ExecuTorch',
    'src/InferenceModel/ExecuTorch/ExecuTorchRunInput.ts -> ExecuTorch',
    'src/InferenceModel/ExecuTorch/ExecuTorchRuntime.ts -> ExecuTorch',
    'src/InferenceModel/InferenceModelRegistry.ts -> InferenceModel',
    'src/InferenceModel/Llm/LlmChatTemplate.ts -> Llm',
    'src/InferenceModel/Llm/LlmChatTemplateReader.ts -> Llm',
    'src/InferenceModel/Llm/LlmModel.ts -> Llm',
    'src/InferenceModel/Llm/LlmRunner.ts -> Llm',
    'src/InferenceModel/Llm/LlmRunnerLoader.ts -> Llm',
    'src/InferenceModel/Llm/LlmTextRunner.ts -> Llm',
    'src/InferenceModel/Llm/Value/LlmBundle.ts -> Llm',
    'src/InferenceModel/Pitch/Pitch.ts -> Pitch',
    'src/InferenceModel/Pitch/PitchConfig.ts -> Pitch',
    'src/InferenceModel/Pitch/PitchEstimate.ts -> Pitch',
    'src/InferenceModel/Vad/Vad.ts -> Vad',
    'src/InferenceModel/Vad/VadConfig.ts -> Vad',
    'src/Localization/Localization.ts -> Localization',
    'src/Pipeline/Background/BackgroundLeaseCoordinator.ts -> Background',
    'src/Pipeline/Background/BackgroundLeaseJournal.ts -> Background',
    'src/Pipeline/Background/BackgroundLeaseSession.ts -> Background',
    'src/Pipeline/Background/Value/BackgroundLeaseReport.ts -> Background',
    'src/Pipeline/Collation/CollationDeltaFormatter.ts -> Collation',
    'src/Pipeline/Collation/Value/CollationRequest.ts -> Collation',
    'src/Pipeline/Cut/CutPhraseBuilder.ts -> Cut',
    'src/Pipeline/Cut/Value/CutPhrase.ts -> Cut',
    'src/Pipeline/DeviceState/Value/DeviceState.ts -> DeviceState',
    'src/Pipeline/Live/LivePhraseCutter.ts -> Live',
    'src/Pipeline/Orchestration/PipelineActivity.ts -> Pipeline',
    'src/Pipeline/Orchestration/PipelineBootstrapper.ts -> Pipeline',
    'src/Pipeline/Orchestration/PipelineLifecycle.ts -> Pipeline',
    'src/Pipeline/Orchestration/PipelineWorker.ts -> Pipeline',
    'src/Pipeline/Orchestration/Value/PipelineActivityReading.ts -> Pipeline',
    'src/Pipeline/Prosody/Habit/Value/HabitRange.ts -> Habit',
    'src/Pipeline/Prosody/Habit/Value/HabitStatus.ts -> Habit',
    'src/Pipeline/Prosody/Measure/ProsodyMeasureAggregator.ts -> Prosody',
    'src/Pipeline/Prosody/Measure/ProsodyTrackSetBuilder.ts -> Prosody',
    'src/Pipeline/Prosody/Measure/Value/MeasureScale.ts -> Measure',
    'src/Pipeline/Prosody/Measure/Value/ProsodyAggregate.ts -> Prosody',
    'src/Pipeline/Prosody/Measure/Value/ProsodyMeasure.ts -> Prosody',
    'src/Pipeline/Prosody/Measure/Value/ProsodyMeasureInput.ts -> Prosody',
    'src/Pipeline/Prosody/Measure/Value/ProsodyMeasurePolicy.ts -> Prosody',
    'src/Pipeline/Prosody/Measure/Value/ProsodyTrack.ts -> Prosody',
    'src/Pipeline/Prosody/Measure/Value/ProsodyTrackSet.ts -> Prosody',
    'src/Pipeline/Prosody/MergedTurn/Value/MergedTurn.ts -> MergedTurn',
    'src/Pipeline/Prosody/MergedTurn/Value/ProsodyTurnSelection.ts -> Prosody',
    'src/Pipeline/Prosody/Reading/ProsodyTurnMatcher.ts -> Prosody',
    'src/Pipeline/Prosody/Reading/ProsodyTurnSelector.ts -> Prosody',
    'src/Pipeline/Prosody/Reading/Value/ProsodyTurn.ts -> Prosody',
    'src/Pipeline/Prosody/SpeechTurn/SpeechTurnProsodyAnalyzer.ts -> SpeechTurn',
    'src/Pipeline/Prosody/SpeechTurn/SpeechTurnProsodyStopwatch.ts -> SpeechTurn',
    'src/Pipeline/Prosody/SpeechTurn/Value/SpeechTurnIntensityAnalysis.ts -> SpeechTurn',
    'src/Pipeline/Prosody/SpeechTurn/Value/SpeechTurnProsody.ts -> SpeechTurn',
    'src/Pipeline/Prosody/SpeechTurn/Value/SpeechTurnProsodyAnalysis.ts -> SpeechTurn',
    'src/Pipeline/Prosody/SpeechTurn/Value/SpeechTurnProsodyTiming.ts -> SpeechTurn',
    'src/Pipeline/Recording/RecordingReaderCache.ts -> Recording',
    'src/Pipeline/Recording/RecordingSampleReader.ts -> Recording',
    'src/Pipeline/Step/Value/StepJobTiming.ts -> Step',
    'src/Pipeline/Summary/Value/SummaryBlockBudget.ts -> Summary',
    'src/Pipeline/Summary/Value/SummaryBlockPlan.ts -> Summary',
    'src/Pipeline/Throttle/Cooldown/Value/Cooldown.ts -> Cooldown',
    'src/Pipeline/Throttle/Postponement/Value/Postponement.ts -> Postponement',
    'src/Pipeline/Value/PipelineStopwatch.ts -> Pipeline',
    'src/Scenario/Exception/ScenarioException.ts -> Scenario',
    'src/Scenario/ScenarioMode.ts -> Scenario',
    'src/Search/Inflector/InflectorResolver.ts -> Inflector',
    'src/Search/SearchTextTokenizer.ts -> Search',
    'src/Search/Value/SearchTermCount.ts -> Search',
    'src/ViewModel/Activity/ActivityBarState.ts -> Activity',
    'src/ViewModel/Device/DeviceMonitor.ts -> Device',
    'src/ViewModel/Encounter/Analysis/AnalysisLoader.ts -> Analysis',
    'src/ViewModel/Encounter/Analysis/AnalysisPresenter.ts -> Analysis',
    'src/ViewModel/Encounter/Analysis/AnalysisState.ts -> Analysis',
    'src/ViewModel/Encounter/Analysis/Value/AnalysisConfirmation.ts -> Analysis',
    'src/ViewModel/Encounter/Analysis/Value/AnalysisView.ts -> Analysis',
    'src/ViewModel/Encounter/Export/ExportState.ts -> Export',
    'src/ViewModel/Encounter/Export/Value/ExportRequest.ts -> Export',
    'src/ViewModel/Encounter/List/EncounterListState.ts -> Encounter',
    'src/ViewModel/Encounter/List/EncounterPreviewFormatter.ts -> Encounter',
    'src/ViewModel/Encounter/List/EncounterPreviewLoader.ts -> Encounter',
    'src/ViewModel/Encounter/List/Value/EncounterPreviewView.ts -> Encounter',
    'src/ViewModel/Encounter/Recording/RecordingScreenState.ts -> Recording',
    'src/ViewModel/Encounter/Sheet/EncounterSheetLoader.ts -> Encounter',
    'src/ViewModel/Encounter/Sheet/EncounterSheetPresenter.ts -> Encounter',
    'src/ViewModel/Encounter/Sheet/EncounterSheetState.ts -> Encounter',
    'src/ViewModel/Encounter/Sheet/Value/EncounterJobStatus.ts -> Encounter',
    'src/ViewModel/Encounter/Sheet/Value/EncounterSheetView.ts -> Encounter',
    'src/ViewModel/Encounter/Sheet/Voice/Value/VoiceChange.ts -> Voice',
    'src/ViewModel/Encounter/Sheet/Voice/Value/VoiceChangeView.ts -> Voice',
    'src/ViewModel/Encounter/Sheet/Voice/Value/VoiceCurveSet.ts -> Voice',
    'src/ViewModel/Encounter/Sheet/Voice/Value/VoiceFigureView.ts -> Voice',
    'src/ViewModel/Encounter/Sheet/Voice/Value/VoiceGapView.ts -> Voice',
    'src/ViewModel/Encounter/Sheet/Voice/Value/VoiceHeadline.ts -> Voice',
    'src/ViewModel/Encounter/Sheet/Voice/Value/VoiceIssueView.ts -> Voice',
    'src/ViewModel/Encounter/Sheet/Voice/Value/VoiceMeasureValue.ts -> Voice',
    'src/ViewModel/Encounter/Sheet/Voice/Value/VoiceTechnicalRow.ts -> Voice',
    'src/ViewModel/Encounter/Sheet/Voice/Value/VoiceUsualAspectView.ts -> Voice',
    'src/ViewModel/Encounter/Sheet/Voice/VoiceFormatter.ts -> Voice',
    'src/ViewModel/Encounter/Sheet/Voice/VoiceTabPresenter.ts -> Voice',
    'src/ViewModel/Encounter/Sheet/Voice/VoiceTechnicalFormatter.ts -> Voice',
    'src/ViewModel/Home/HomeFormatter.ts -> Home',
    'src/ViewModel/Home/HomePatientCardLoader.ts -> Home',
    'src/ViewModel/Home/HomePresenter.ts -> Home',
    'src/ViewModel/Home/HomeState.ts -> Home',
    'src/ViewModel/Home/Value/HomePatientCard.ts -> Home',
    'src/ViewModel/Home/Value/HomeScreenView.ts -> Home',
    'src/ViewModel/Model/ModelInstallState.ts -> Model',
    'src/ViewModel/Model/Value/ModelInstallSummary.ts -> Model',
    'src/ViewModel/Model/Value/ModelRow.ts -> Model',
    'src/ViewModel/Model/Value/ModelStorageRow.ts -> Model',
    'src/ViewModel/Onboarding/OnboardingSchema.ts -> Onboarding',
    'src/ViewModel/Onboarding/OnboardingState.ts -> Onboarding',
    'src/ViewModel/Patient/List/PatientListState.ts -> Patient',
    'src/ViewModel/Patient/Sheet/PatientSheetLoader.ts -> Patient',
    'src/ViewModel/Patient/Sheet/PatientSheetPresenter.ts -> Patient',
    'src/ViewModel/Patient/Sheet/PatientSheetState.ts -> Patient',
    'src/ViewModel/Patient/Sheet/Value/PatientSheetView.ts -> Patient',
    'src/ViewModel/Patient/Value/PatientRowView.ts -> Patient',
    'src/ViewModel/PatientSearch/PatientSearchLoader.ts -> PatientSearch',
    'src/ViewModel/PatientSearch/PatientSearchPresenter.ts -> PatientSearch',
    'src/ViewModel/PatientSearch/PatientSearchState.ts -> PatientSearch',
    'src/ViewModel/PatientSearch/Value/PatientSearchScreenView.ts -> PatientSearch',
    'src/ViewModel/Queue/QueueFormatter.ts -> Queue',
    'src/ViewModel/Queue/QueueScreenPresenter.ts -> Queue',
    'src/ViewModel/Queue/QueueScreenState.ts -> Queue',
    'src/ViewModel/Queue/QueueState.ts -> Queue',
    'src/ViewModel/Queue/Value/QueueBannerView.ts -> Queue',
    'src/ViewModel/Queue/Value/QueueContent.ts -> Queue',
    'src/ViewModel/Queue/Value/QueueScreenView.ts -> Queue',
    'src/ViewModel/Scenario/ScenarioPresenter.ts -> Scenario',
    'src/ViewModel/Scenario/ScenarioState.ts -> Scenario',
    'src/ViewModel/Scenario/Value/ScenarioGuestView.ts -> Scenario',
    'src/ViewModel/Scenario/Value/ScenarioPackView.ts -> Scenario',
    'src/ViewModel/Scenario/Value/ScenarioProgressView.ts -> Scenario',
    'src/ViewModel/Scenario/Value/ScenarioTherapistView.ts -> Scenario',
    'src/ViewModel/ScreenLoad/ScreenLoadState.ts -> ScreenLoad',
    'src/ViewModel/Settings/SettingsFormatter.ts -> Settings',
    'src/ViewModel/Settings/SettingsPresenter.ts -> Settings',
    'src/ViewModel/Settings/SettingsState.ts -> Settings',
    'src/ViewModel/Settings/SettingsVoicePresenter.ts -> Settings',
    'src/ViewModel/Settings/SettingsVoiceState.ts -> Settings',
    'src/ViewModel/Start/KitRecovery/KitRecoveryPresenter.ts -> KitRecovery',
    'src/ViewModel/Start/KitRecovery/KitRecoveryState.ts -> KitRecovery',
    'src/ViewModel/Start/Unlock/UnlockActionFormatter.ts -> Unlock',
    'src/ViewModel/Start/Unlock/UnlockPresenter.ts -> Unlock',
    'src/ViewModel/Start/Unlock/UnlockState.ts -> Unlock',
    'src/ViewModel/Start/Unlock/Value/UnlockActionView.ts -> Unlock',
    'src/ViewModel/Start/Unlock/Value/UnlockView.ts -> Unlock',
    'src/ViewModel/Voice/History/Value/VoiceHistoryView.ts -> Voice',
    'src/ViewModel/Voice/History/VoiceHistoryPresenter.ts -> Voice',
    'src/ViewModel/Voice/History/VoiceHistoryScreenLoader.ts -> Voice',
    'src/ViewModel/Voice/History/VoiceHistoryState.ts -> Voice',
    'src/ViewModel/Voice/Identification/Value/VoiceIdentificationView.ts -> Voice',
    'src/ViewModel/Voice/Identification/VoiceIdentificationLoader.ts -> Voice',
    'src/ViewModel/Voice/Identification/VoiceIdentificationPresenter.ts -> Voice',
    'src/ViewModel/Voice/Identification/VoiceIdentificationState.ts -> Voice',
];

interface FileStat {
    path: string;
    content: string;
}

const isSourceFile = (path: string): boolean => /\.(ts|tsx)$/.test(path);

const collectSourceFiles = (directory: string): string[] => {
    const entries = readdirSync(directory, { withFileTypes: true });
    const paths: string[] = [];
    for (const entry of entries) {
        const path = posix.join(directory, entry.name);
        if (entry.isDirectory()) {
            if (!IGNORED_DIRECTORIES.has(path)) {
                paths.push(...collectSourceFiles(path));
            }
        } else if (isSourceFile(path)) {
            paths.push(path);
        }
    }

    return paths;
};

const namespaceFoldersOf = (path: string): string[] =>
    path
        .split('/')
        .slice(1, -1)
        .filter((folder) => !TRANSPARENT_FOLDERS.has(folder));

/** True when the class starts with the folder as a whole word: `PcmPump` repeats `Pcm`, never `Pcmx`. */
const startsWithFolder = (className: string, folder: string): boolean =>
    className.startsWith(folder) && !/^[a-z]/.test(className.slice(folder.length));

const findViolations = (files: readonly FileStat[]): string[] => {
    const violations = new Set<string>();
    for (const file of files) {
        const folders = namespaceFoldersOf(file.path);
        for (const match of file.content.matchAll(CLASS_DECLARATION)) {
            for (const folder of folders) {
                if (startsWithFolder(match[1], folder)) {
                    violations.add(`${file.path} -> ${folder}`);
                }
            }
        }
    }

    return [...violations].sort();
};

const readRepoSourceFiles = (): FileStat[] =>
    collectSourceFiles(SOURCE_ROOT).map((path) => ({ path, content: readFileSync(path, 'utf-8') }));

const VIOLATION_SAMPLES: readonly FileStat[] = [
    {
        path: 'src/ViewModel/Settings/Value/SettingsSecurityView.ts',
        content: 'export class SettingsSecurityView {}\n',
    },
    {
        path: 'src/ViewModel/Encounter/Sheet/Value/EncounterHeadingView.ts',
        content: 'export class EncounterHeadingView {}\n',
    },
    {
        path: 'src/Scenario/ScenarioPack.ts',
        content: 'export abstract class ScenarioPack {}\n',
    },
];

const CLEAN_SAMPLES: readonly FileStat[] = [
    {
        path: 'src/ViewModel/Settings/Value/SecurityView.ts',
        content: 'export class SecurityView {}\n',
    },
    {
        path: 'src/Pipeline/Live/PcmBatch.ts',
        content: 'export class PcmBatch {}\n',
    },
    {
        path: 'src/ViewModel/Encounter/Sheet/Value/HeadingView.ts',
        content: 'export class HeadingView {}\n',
    },
    {
        path: 'src/Search/TextTokenizer.ts',
        content: 'const label = "export class SearchThing {}";\n',
    },
];

describe(findViolations, () => {
    it('flags a class repeating one of its enclosing folders, the Value folder aside', () => {
        expect(findViolations(VIOLATION_SAMPLES)).toEqual([
            'src/Scenario/ScenarioPack.ts -> Scenario',
            'src/ViewModel/Encounter/Sheet/Value/EncounterHeadingView.ts -> Encounter',
            'src/ViewModel/Settings/Value/SettingsSecurityView.ts -> Settings',
        ]);
    });

    it('keeps classes whose folder name only appears inside the name or in a string', () => {
        expect(findViolations(CLEAN_SAMPLES)).toEqual([]);
    });

    it('keeps the source free of new folder repetitions', () => {
        expect(findViolations(readRepoSourceFiles())).toEqual([...NAMESPACE_EXCEPTIONS].sort());
    });
});
