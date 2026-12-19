import type React from 'react';
import { StyleSheet } from 'react-native';
import { Panel, ProgressBar, Text } from '@/Components/Kit';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    label: string | null;
    progress: number;
}

/** The model download progress, above the record hero. */
export function DownloadPanel({ label, progress }: Props): React.JSX.Element | null {
    if (label === null) {
        return null;
    }

    return (
        <Panel>
            <Text style={STYLES.strong}>{label}</Text>
            <ProgressBar progress={progress} label={label} />
        </Panel>
    );
}

const STYLES = StyleSheet.create({
    strong: { fontSize: 15, fontWeight: '600', color: PaperInk.TEXT },
});
