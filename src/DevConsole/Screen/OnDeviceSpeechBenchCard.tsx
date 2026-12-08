import { CircleAlert, Download, Play, RefreshCw, Square } from 'lucide-react-native';
import type React from 'react';
import { ButtonKind, Notice, Panel, PillButton, SwitchRow, Text } from '@/Components/Kit';
import { Metric } from '@/theme/Metric';
import { Tone } from '@/theme/Tone';
import { TypeScale } from '@/theme/TypeScale';
import { DevConsoleField } from './DevConsoleField';

interface Props {
    readonly availability: string | null;
    readonly error: string | null;
    readonly isDictationEngine: boolean;
    readonly isLoading: boolean;
    readonly isNativeFileFeed: boolean;
    readonly isPacedRealTime: boolean;
    readonly isRunning: boolean;
    readonly isSegmentedSession: boolean;
    readonly latestHypothesis: string | null;
    readonly locale: string;
    readonly report: string | null;
    readonly wavFileName: string;
    readonly onDictationEngineChange: (input: boolean) => void;
    readonly onInstallAssets: () => void;
    readonly onLocaleChange: (input: string) => void;
    readonly onNativeFileFeedChange: (input: boolean) => void;
    readonly onPacedRealTimeChange: (input: boolean) => void;
    readonly onRefreshAvailability: () => void;
    readonly onRun: () => void;
    readonly onSegmentedSessionChange: (input: boolean) => void;
    readonly onStop: () => void;
    readonly onWavFileNameChange: (input: string) => void;
}

export const OnDeviceSpeechBenchCard = ({
    availability,
    error,
    isDictationEngine,
    isLoading,
    isNativeFileFeed,
    isPacedRealTime,
    isRunning,
    isSegmentedSession,
    latestHypothesis,
    locale,
    report,
    wavFileName,
    onDictationEngineChange,
    onInstallAssets,
    onLocaleChange,
    onNativeFileFeedChange,
    onPacedRealTimeChange,
    onRefreshAvailability,
    onRun,
    onSegmentedSessionChange,
    onStop,
    onWavFileNameChange,
}: Props): React.JSX.Element => {
    return (
        <Panel>
            <Text style={TypeScale.HEADLINE}>On-device speech (offline)</Text>
            <Text style={TypeScale.CAPTION}>
                Transcribes the device fixture through the OS engine (Android on-device SpeechRecognizer, iOS 26
                SpeechAnalyzer) and exports statements with word timings for the WER / silence / boundary bench against
                Whisper. Install the language pack once online, then run in airplane mode: the run never opens a network
                path.
            </Text>
            <DevConsoleField label="Wav file name (device Documents)" value={wavFileName} onChangeText={onWavFileNameChange} />
            <DevConsoleField label="Locale" value={locale} onChangeText={onLocaleChange} />
            <SwitchRow
                title="Dictation engine"
                detail="When off, the transcription engine preset runs (voice search preset on Android is not used)"
                isOn={isDictationEngine}
                onChange={onDictationEngineChange}
            />
            <SwitchRow
                title="Native file feed (iOS)"
                detail="Diagnostic: the analyzer reads the file itself instead of our PCM pipe"
                isOn={isNativeFileFeed}
                onChange={onNativeFileFeedChange}
            />
            <SwitchRow
                title="Real-time feed (Android)"
                detail="When off, the PCM is pushed in burst through the audio pipe"
                isOn={isPacedRealTime}
                onChange={onPacedRealTimeChange}
            />
            <SwitchRow
                title="Segmented session (Android)"
                detail="Per-utterance final results, needed for long fixtures"
                isOn={isSegmentedSession}
                onChange={onSegmentedSessionChange}
            />
            <PillButton
                kind={ButtonKind.Outline}
                label="Check availability"
                onPress={onRefreshAvailability}
                icon={RefreshCw}
                isLoading={isLoading && !isRunning}
                height={Metric.PILL_IN_CARD_HEIGHT}
            />
            <PillButton
                kind={ButtonKind.Outline}
                label="Install language pack (online)"
                onPress={onInstallAssets}
                icon={Download}
                isLoading={isLoading && !isRunning}
                height={Metric.PILL_IN_CARD_HEIGHT}
            />
            <PillButton
                kind={ButtonKind.Primary}
                label="Run on-device STT"
                onPress={onRun}
                icon={Play}
                isLoading={isRunning}
                height={Metric.PILL_IN_CARD_HEIGHT}
            />
            <PillButton
                kind={ButtonKind.Outline}
                label="Stop"
                onPress={onStop}
                icon={Square}
                isLoading={false}
                height={Metric.PILL_IN_CARD_HEIGHT}
            />
            {availability != null && <Text style={TypeScale.CAPTION}>{`Availability: ${availability}`}</Text>}
            {report != null && <Text style={TypeScale.CAPTION}>{report}</Text>}
            {isRunning && latestHypothesis != null && <Text style={TypeScale.CAPTION}>{latestHypothesis}</Text>}
            {error != null && <Notice text={error} icon={CircleAlert} tone={Tone.Danger} />}
        </Panel>
    );
};
