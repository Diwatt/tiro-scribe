import { CircleAlert } from 'lucide-react-native';
import type React from 'react';
import { Notice, Panel, SegmentedControl, Text } from '@/Components';
import { AsrEngineKind, AsrEngineProfile } from '@/InferenceModel/Asr';
import { Tone } from '@/theme/Tone';
import { TypeScale } from '@/theme/TypeScale';

interface Props {
    readonly currentKind: AsrEngineKind;
    readonly downloadSummary: string | null;
    readonly error: string | null;
    readonly onSelect: (kind: AsrEngineKind) => void;
}

/** ASR engine selector: switches the catalogue variant, the model bundle and the step profiles. */
export const AsrEngineCard = ({
    currentKind,
    downloadSummary,
    error,
    onSelect,
}: Props): React.JSX.Element => {
    const options: ReadonlyArray<{ kind: AsrEngineKind; label: string }> = [
        { kind: AsrEngineKind.Whisper, label: 'Whisper' },
        { kind: AsrEngineKind.ParakeetUltra, label: 'Parakeet ultra' },
    ];
    const selectedIndex = Math.max(
        options.findIndex((option) => option.kind === currentKind),
        0,
    );
    const profile = AsrEngineProfile.getProfile(currentKind);

    return (
        <Panel>
            <Text style={TypeScale.HEADLINE}>ASR engine</Text>
            <Text style={TypeScale.CAPTION}>
                Chooses which ASR bundle the pipeline loads. Switching unloads the running ASR model and downloads the
                matching variant.
            </Text>
            <SegmentedControl
                options={options.map((option) => option.label)}
                selectedIndex={selectedIndex}
                onChange={(index) => onSelect(options[index].kind)}
                label="ASR engine"
            />
            <Text style={TypeScale.CAPTION}>
                {`${profile.catalogueVariantId} · max window ${profile.maxWindowMs} ms · ${profile.modelVersion}`}
            </Text>
            {downloadSummary != null && <Text style={TypeScale.CAPTION}>{downloadSummary}</Text>}
            {error != null && <Notice text={error} icon={CircleAlert} tone={Tone.Danger} />}
        </Panel>
    );
};
