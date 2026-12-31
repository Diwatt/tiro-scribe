import { ChevronRight } from 'lucide-react-native';
import type React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Panel, SectionLabel, Tag, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import { Tone } from '@/theme/Tone';
import type { ThemeSectionView } from '@/ViewModel/PatientSearch/Value/ThemeSectionView';

interface Props {
    view: ThemeSectionView;
    onPick?: (theme: string) => void;
}

/** The themes that come back, one bar per encounter. TODO(data): the tag goes with the samples of ThemeFormatter. */
export function PatientThemeList({ view, onPick }: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <>
            <SectionLabel label={LL.synthesis.themes()} detail={view.periodLabel} />
            <Tag label={LL.sampleContent.tag()} tone={Tone.Pending} />
            <Panel isPadded={false}>
                {view.themes.map((theme, index) => (
                    <Pressable
                        key={theme.name}
                        onPress={() => onPick?.(theme.name)}
                        accessibilityRole="button"
                        accessibilityLabel={theme.accessibilityLabel}
                        style={[STYLES.row, index > 0 && STYLES.divided]}
                    >
                        <View style={STYLES.texts}>
                            <Text style={STYLES.name}>{theme.name}</Text>
                            <Text style={STYLES.count}>{theme.countLabel}</Text>
                        </View>
                        <View style={STYLES.bars}>
                            {theme.bars.map((bar, position) => (
                                <View
                                    // biome-ignore lint/suspicious/noArrayIndexKey: one bar per encounter, never reordered
                                    key={position}
                                    style={[
                                        STYLES.bar,
                                        bar > 0 && STYLES.present,
                                        { height: Math.max(3, Math.round(bar * 30)) },
                                    ]}
                                />
                            ))}
                        </View>
                        <ChevronRight size={16} color={PaperInk.CHEVRON} strokeWidth={2.4} />
                    </Pressable>
                ))}
            </Panel>
        </>
    );
}

const STYLES = StyleSheet.create({
    bar: { flex: 1, borderRadius: 2, backgroundColor: PaperInk.TRACK },
    bars: { flex: 1, height: 30, flexDirection: 'row', alignItems: 'flex-end', gap: 3 },
    count: { fontSize: 13, lineHeight: 18, color: PaperInk.TEXT_MUTED },
    divided: { borderTopWidth: 1, borderTopColor: PaperInk.LINE },
    name: { fontSize: 16, fontWeight: '600', color: PaperInk.TEXT },
    present: { backgroundColor: PaperInk.TEXT_SOFT },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingLeft: 16, paddingRight: 12 },
    texts: { width: 108, gap: 2 },
});
