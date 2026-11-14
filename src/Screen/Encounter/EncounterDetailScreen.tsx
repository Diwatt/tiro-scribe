import { Search, Share } from 'lucide-react-native';
import type React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { NavigationBar, RoundIconButton, ScreenFrame, SegmentedControl, Tag } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import { type EncounterVoice, EncounterTab, type TranscriptLine } from '@/Screen/Display';
import { PaperInk } from '@/theme/PaperInk';
import { TypeScale } from '@/theme/TypeScale';
import { EncounterTranscriptTab } from './EncounterTranscriptTab';
import { EncounterVoiceTab } from './EncounterVoiceTab';

interface Props {
    patientName: string;
    rank: number;
    title: string;
    duration: string;
    lines: ReadonlyArray<TranscriptLine>;
    voice: EncounterVoice;
    selectedTab: EncounterTab;
    onSelectTab?: (tab: EncounterTab) => void;
    onBack?: () => void;
    onSearch?: () => void;
    onExport?: () => void;
}

/** One encounter: transcript with timing cues, and the voice compared with the patient's habit. */
export function EncounterDetailScreen(props: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const nbOut = props.voice.getNbOutOfHabit();
    const nbPersistent = props.voice.getNbPersistent();
    const summary =
        nbOut === 1 ? LL.encounterDetail.outOfHabitOne() : LL.encounterDetail.outOfHabitMany({ count: nbOut });

    return (
        <ScreenFrame>
            <NavigationBar
                backLabel={LL.homeScreen.title()}
                onBack={props.onBack}
                trailing={
                    <>
                        <RoundIconButton icon={Search} label={LL.shell.search()} onPress={props.onSearch} />
                        <RoundIconButton icon={Share} label={LL.shell.export()} onPress={props.onExport} />
                    </>
                }
            />
            <View style={STYLES.heading}>
                <View style={STYLES.tags}>
                    <Tag label={props.patientName} />
                    <Text style={TypeScale.CAPTION}>{LL.encounter.nth({ rank: props.rank })}</Text>
                </View>
                <Text style={TypeScale.TITLE} accessibilityRole="header">
                    {props.title}
                </Text>
                <Text style={TypeScale.CAPTION}>{LL.encounter.meta({ duration: props.duration })}</Text>
            </View>
            {nbOut > 0 && props.selectedTab === EncounterTab.Transcript ? (
                <Pressable
                    style={({ pressed }) => [STYLES.banner, pressed && STYLES.bannerPressed]}
                    onPress={() => props.onSelectTab?.(EncounterTab.Voice)}
                    accessibilityRole="button"
                >
                    <View style={STYLES.bannerDot} />
                    <Text style={STYLES.bannerText}>
                        <Text style={STYLES.bannerStrong}>{summary}</Text>
                        {nbPersistent > 0 ? ` · ${LL.encounterDetail.persistent({ count: nbPersistent })}` : ''}
                    </Text>
                </Pressable>
            ) : null}
            <SegmentedControl
                label={LL.encounterDetail.tabsLabel()}
                options={[LL.encounterDetail.tabTranscript(), LL.encounterDetail.tabVoice()]}
                badges={[null, nbOut > 0 ? String(nbOut) : null]}
                selectedIndex={props.selectedTab}
                onChange={(index) => props.onSelectTab?.(index as EncounterTab)}
            />
            {props.selectedTab === EncounterTab.Transcript ? (
                <EncounterTranscriptTab lines={props.lines} />
            ) : (
                <EncounterVoiceTab voice={props.voice} />
            )}
        </ScreenFrame>
    );
}

const STYLES = StyleSheet.create({
    banner: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingVertical: 9,
        paddingHorizontal: 12,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: PaperInk.OCHRE_SOFT,
        backgroundColor: PaperInk.OCHRE_WASH,
    },
    bannerDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: PaperInk.OCHRE },
    bannerPressed: { opacity: 0.7 },
    bannerStrong: { fontWeight: '700' },
    bannerText: { flex: 1, fontSize: 13, lineHeight: 18, color: PaperInk.OCHRE_INK },
    heading: { gap: 5, paddingHorizontal: 4 },
    tags: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
