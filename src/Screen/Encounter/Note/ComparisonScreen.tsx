import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { NavigationBar, ScreenFrame, Tag, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import { Tone } from '@/theme/Tone';
import { TypeScale } from '@/theme/TypeScale';
import { ComparisonKind } from '@/ViewModel/Encounter/Note/Value/ComparisonKind';
import type { ComparisonView } from '@/ViewModel/Encounter/Note/Value/ComparisonView';
import { ComparisonResultList } from './ComparisonResultList';
import { ComparisonStatusCard } from './ComparisonStatusCard';

interface Props {
    view: ComparisonView;
    onOpen?: (startMs: number) => void;
    onAdd?: (startMs: number) => void;
    onRetry?: () => void;
    onBack?: () => void;
}

/** The notes next to the encounter: differences to read. TODO(data): the tag goes with ComparisonSample. */
export function ComparisonScreen({ view, onOpen, onAdd, onRetry, onBack }: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <ScreenFrame>
            <NavigationBar backLabel={LL.encounterNote.title()} onBack={onBack} />
            <View style={STYLES.heading}>
                <Text style={TypeScale.TITLE} accessibilityRole="header">
                    {LL.noteComparison.title()}
                </Text>
                <Text style={STYLES.subtitle}>{view.subtitle}</Text>
                {view.isSample ? <Tag label={LL.sampleContent.tag()} tone={Tone.Pending} /> : null}
            </View>
            {view.kind === ComparisonKind.Result ? (
                <ComparisonResultList view={view} onOpen={onOpen} onAdd={onAdd} />
            ) : (
                <ComparisonStatusCard view={view} onRetry={onRetry} />
            )}
        </ScreenFrame>
    );
}

const STYLES = StyleSheet.create({
    heading: { gap: 2, paddingHorizontal: 4 },
    subtitle: { fontSize: 14, lineHeight: 20, color: PaperInk.TEXT_MUTED },
});
