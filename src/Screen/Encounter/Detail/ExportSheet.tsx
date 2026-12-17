import { Share, X } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PillButton, RoundIconButton, SegmentedControl, SwitchRow, Text } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';
import { TypeScale } from '@/theme/TypeScale';

interface Props {
    isPdf: boolean;
    hasTranscript: boolean;
    hasSummary: boolean;
    hasNotes: boolean;
    isMaskingNames: boolean;
    onFormatChange?: (isPdf: boolean) => void;
    onTranscriptChange?: (isOn: boolean) => void;
    onSummaryChange?: (isOn: boolean) => void;
    onNotesChange?: (isOn: boolean) => void;
    onMaskNamesChange?: (isOn: boolean) => void;
    onShare?: () => void;
    onClose?: () => void;
}

/** Export bottom sheet: format, content to include, name masking, system share. */
export function ExportSheet(props: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const insets = useSafeAreaInsets();

    return (
        <View style={STYLES.backdrop}>
            <View style={[STYLES.sheet, { paddingBottom: insets.bottom + 20 }]}>
                <View style={STYLES.grabber} />
                <View style={STYLES.header}>
                    <Text style={[TypeScale.TITLE_SMALL, STYLES.title]} accessibilityRole="header">
                        {LL.exportSheet.title()}
                    </Text>
                    <RoundIconButton icon={X} label={LL.shell.close()} onPress={props.onClose} />
                </View>
                <SegmentedControl
                    label={LL.exportSheet.format()}
                    options={[LL.exportSheet.pdf(), LL.exportSheet.text()]}
                    selectedIndex={props.isPdf ? 0 : 1}
                    onChange={(index) => props.onFormatChange?.(index === 0)}
                />
                <View style={STYLES.group} accessibilityLabel={LL.exportSheet.content()}>
                    <SwitchRow title={LL.exportSheet.transcript()} isOn={props.hasTranscript} onChange={props.onTranscriptChange} />
                    <View style={STYLES.separator} />
                    <SwitchRow title={LL.exportSheet.summary()} isOn={props.hasSummary} onChange={props.onSummaryChange} />
                    <View style={STYLES.separator} />
                    <SwitchRow title={LL.exportSheet.notes()} isOn={props.hasNotes} onChange={props.onNotesChange} />
                </View>
                <View style={STYLES.group}>
                    <SwitchRow
                        title={LL.exportSheet.maskNames()}
                        detail={LL.exportSheet.maskNamesDetail()}
                        isOn={props.isMaskingNames}
                        onChange={props.onMaskNamesChange}
                    />
                </View>
                <PillButton label={LL.exportSheet.share()} icon={Share} onPress={props.onShare} />
                <Text style={[TypeScale.CAPTION, STYLES.footnote]}>{LL.exportSheet.footnote()}</Text>
            </View>
        </View>
    );
}

const STYLES = StyleSheet.create({
    backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: PaperInk.SCRIM },
    footnote: { textAlign: 'center', marginTop: -8 },
    grabber: { alignSelf: 'center', width: 38, height: 5, borderRadius: 3, backgroundColor: PaperInk.LINE_STRONG },
    group: { borderRadius: 18, overflow: 'hidden', backgroundColor: PaperInk.PAPER },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
    separator: { height: 1, marginLeft: Metric.GUTTER, backgroundColor: PaperInk.LINE },
    sheet: {
        gap: 18,
        paddingHorizontal: 20,
        paddingTop: 10,
        borderTopLeftRadius: Metric.RADIUS_SHEET,
        borderTopRightRadius: Metric.RADIUS_SHEET,
        backgroundColor: PaperInk.CARD,
    },
    title: { fontSize: 24 },
});
