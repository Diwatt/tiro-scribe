import { CircleAlert, Share, X } from 'lucide-react-native';
import type React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CheckRow, Notice, PillButton, RoundIconButton, SegmentedControl, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { EncounterExportFormat } from '@/ViewModel/Encounter/Export/Value/EncounterExportOptions';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';
import { Tone } from '@/theme/Tone';
import { TypeScale } from '@/theme/TypeScale';

interface Props {
    format: EncounterExportFormat;
    isTranscriptAvailable: boolean;
    isSummaryAvailable: boolean;
    hasTranscript: boolean;
    hasSummary: boolean;
    hasMetadata: boolean;
    isBusy?: boolean;
    error?: string | null;
    onFormatChange?: (format: EncounterExportFormat) => void;
    onTranscriptChange?: (isOn: boolean) => void;
    onSummaryChange?: (isOn: boolean) => void;
    onMetadataChange?: (isOn: boolean) => void;
    onShare?: () => void;
    onClose?: () => void;
}

/** Export bottom sheet: format, sections to include, error notice and system share. */
export function ExportSheet(props: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const insets = useSafeAreaInsets();
    const hasSelection =
        (props.hasTranscript && props.isTranscriptAvailable) ||
        (props.hasSummary && props.isSummaryAvailable) ||
        props.hasMetadata;
    const isBusy = props.isBusy ?? false;

    return (
        <View style={STYLES.backdrop}>
            <Pressable
                style={StyleSheet.absoluteFill}
                onPress={props.onClose}
                accessibilityRole="button"
                accessibilityLabel={LL.shell.close()}
            />
            <View style={STYLES.sheet}>
                <ScrollView
                    contentContainerStyle={[STYLES.content, { paddingBottom: insets.bottom + 20 }]}
                    showsVerticalScrollIndicator={false}
                >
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
                        selectedIndex={props.format === EncounterExportFormat.Pdf ? 0 : 1}
                        onChange={(index) =>
                            props.onFormatChange?.(
                                index === 0 ? EncounterExportFormat.Pdf : EncounterExportFormat.Text,
                            )
                        }
                    />
                    <View style={STYLES.group} accessibilityLabel={LL.exportSheet.content()}>
                        <CheckRow
                            title={LL.exportSheet.transcript()}
                            isOn={props.hasTranscript}
                            onChange={props.onTranscriptChange}
                            isDisabled={!props.isTranscriptAvailable}
                        />
                        <View style={STYLES.separator} />
                        <CheckRow
                            title={LL.exportSheet.summary()}
                            isOn={props.hasSummary}
                            onChange={props.onSummaryChange}
                            isDisabled={!props.isSummaryAvailable}
                        />
                        <View style={STYLES.separator} />
                        <CheckRow
                            title={LL.exportSheet.metadata()}
                            isOn={props.hasMetadata}
                            onChange={props.onMetadataChange}
                        />
                    </View>
                    {props.error != null ? <Notice text={props.error} icon={CircleAlert} tone={Tone.Danger} /> : null}
                    <PillButton
                        label={LL.exportSheet.share()}
                        icon={Share}
                        onPress={props.onShare}
                        isDisabled={!hasSelection}
                        isLoading={isBusy}
                    />
                    <Text style={[TypeScale.CAPTION, STYLES.footnote]}>{LL.exportSheet.footnote()}</Text>
                </ScrollView>
            </View>
        </View>
    );
}

const STYLES = StyleSheet.create({
    backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: PaperInk.SCRIM },
    content: { gap: 18, paddingHorizontal: 20, paddingTop: 10 },
    footnote: { textAlign: 'center', marginTop: -8 },
    grabber: { alignSelf: 'center', width: 38, height: 5, borderRadius: 3, backgroundColor: PaperInk.LINE_STRONG },
    group: { borderRadius: 18, overflow: 'hidden', backgroundColor: PaperInk.PAPER },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
    separator: { height: 1, marginLeft: Metric.GUTTER, backgroundColor: PaperInk.LINE },
    sheet: {
        maxHeight: '92%',
        borderTopLeftRadius: Metric.RADIUS_SHEET,
        borderTopRightRadius: Metric.RADIUS_SHEET,
        backgroundColor: PaperInk.CARD,
        overflow: 'hidden',
    },
    title: { fontSize: 24 },
});
