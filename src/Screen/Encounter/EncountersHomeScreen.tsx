import { Lock, Plug, TriangleAlert } from 'lucide-react-native';
import type React from 'react';
import { Fragment } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { IconTile, LargeTitle, Panel, ProgressBar, ScreenFrame, Tag, Text } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import type { EncounterPreview } from '@/Screen/Display';
import { Metric } from '@/theme/Metric';
import { FirstEncounterGuide } from './FirstEncounterGuide';
import { PaperInk } from '@/theme/PaperInk';
import { SubjectColor } from '@/theme/SubjectColor';
import { Tone } from '@/theme/Tone';

interface Props {
    dateLabel: string;
    recent: ReadonlyArray<EncounterPreview>;
    runningPercent?: number;
    runningDetail?: string;
    nbWaitingEncounters?: number;
    freeSpace?: string;
    isSetupNeeded?: boolean;
    downloadLabel?: string;
    downloadProgress?: number;
    isRecordDisabled?: boolean;
    onRecord?: () => void;
    onSetup?: () => void;
    onOpenQueue?: () => void;
    onOpenEncounter?: (id: string) => void;
}

/** Encounters tab: start an encounter, see what waits for transcription, reopen recent encounters. */
export function EncountersHomeScreen(props: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const nbWaiting = props.nbWaitingEncounters ?? 0;
    const hasQueue = props.runningPercent !== undefined || nbWaiting > 0;

    return (
        <ScreenFrame hasTabBar>
            <LargeTitle
                overline={props.dateLabel}
                title={LL.homeScreen.title()}
                trailing={<Tag label={LL.homeScreen.onDevice()} tone={Tone.Privacy} icon={Lock} />}
            />
            {props.isSetupNeeded ? (
                <Panel>
                    <View style={STYLES.setup}>
                        <IconTile icon={TriangleAlert} tone={Tone.Ochre} size={40} />
                        <View style={STYLES.flex}>
                            <Text style={STYLES.strong}>{LL.homeScreen.setupTitle()}</Text>
                            <Text style={STYLES.muted}>{LL.homeScreen.setupBody()}</Text>
                        </View>
                        <Text style={STYLES.link} onPress={props.onSetup} accessibilityRole="button">
                            {LL.homeScreen.setupAction()}
                        </Text>
                    </View>
                </Panel>
            ) : null}
            {props.downloadLabel !== undefined ? (
                <Panel>
                    <Text style={STYLES.strong}>{props.downloadLabel}</Text>
                    <ProgressBar progress={props.downloadProgress ?? 0} label={props.downloadLabel} />
                </Panel>
            ) : null}
            <Pressable
                onPress={props.onRecord}
                disabled={props.isRecordDisabled}
                accessibilityRole="button"
                accessibilityLabel={LL.homeScreen.start()}
                style={({ pressed }) => [
                    STYLES.hero,
                    pressed && STYLES.heroPressed,
                    props.isRecordDisabled && STYLES.dimmed,
                ]}
            >
                {({ pressed }) => (
                    <>
                        <View style={[STYLES.recordOuter, pressed && STYLES.recordOuterPressed]}>
                            <View style={[STYLES.recordDot, pressed && STYLES.recordDotPressed]} />
                        </View>
                        <View style={STYLES.flex}>
                            <Text style={STYLES.heroTitle}>{LL.homeScreen.start()}</Text>
                            <Text style={STYLES.heroDetail}>
                                {props.freeSpace
                                    ? `${LL.homeScreen.startDetail()} · ${props.freeSpace}`
                                    : LL.homeScreen.startDetail()}
                            </Text>
                        </View>
                    </>
                )}
            </Pressable>
            {hasQueue ? (
                <View style={STYLES.section}>
                    <View style={STYLES.sectionHead}>
                        <Text style={STYLES.sectionTitle} accessibilityRole="header">
                            {LL.homeScreen.toTranscribe()}
                        </Text>
                        <Text style={STYLES.seeAll} onPress={props.onOpenQueue} accessibilityRole="button">
                            {LL.homeScreen.seeAll()}
                        </Text>
                    </View>
                    <View style={STYLES.tiles}>
                        {props.runningPercent !== undefined ? (
                            <Pressable
                                onPress={props.onOpenQueue}
                                accessibilityRole="button"
                                style={[STYLES.tile, STYLES.tileRunning]}
                            >
                                <ProgressRing percent={props.runningPercent} />
                                <View style={STYLES.tileTexts}>
                                    <Text style={[STYLES.tileTitle, STYLES.runningInk]}>
                                        {LL.homeScreen.running({ percent: props.runningPercent })}
                                    </Text>
                                    {props.runningDetail ? (
                                        <Text style={[STYLES.tileDetail, STYLES.runningInk]}>{props.runningDetail}</Text>
                                    ) : null}
                                </View>
                            </Pressable>
                        ) : null}
                        {nbWaiting > 0 ? (
                            <Pressable
                                onPress={props.onOpenQueue}
                                accessibilityRole="button"
                                style={[STYLES.tile, STYLES.tileWaiting]}
                            >
                                <View style={STYLES.tileIcon}>
                                    <Plug size={22} color={PaperInk.PENDING_INK} strokeWidth={2} />
                                </View>
                                <View style={STYLES.tileTexts}>
                                    <Text style={[STYLES.tileTitle, STYLES.waitingInk]}>
                                        {LL.homeScreen.waiting({ count: nbWaiting })}
                                    </Text>
                                    <Text style={[STYLES.tileDetail, STYLES.waitingInk]}>{LL.homeScreen.nextCharge()}</Text>
                                </View>
                            </Pressable>
                        ) : null}
                        {props.runningPercent === undefined || nbWaiting === 0 ? <View style={STYLES.flex} /> : null}
                    </View>
                </View>
            ) : null}
            {props.recent.length === 0 ? (
                hasQueue ? null : <FirstEncounterGuide />
            ) : (
                <View style={STYLES.section}>
                    <Text style={[STYLES.sectionTitle, STYLES.sectionPadded]} accessibilityRole="header">
                        {LL.homeScreen.recent()}
                    </Text>
                    <View style={STYLES.recentCard}>
                        {props.recent.map((encounter, index) => (
                            <Fragment key={encounter.id}>
                                {index > 0 ? <View style={STYLES.separator} /> : null}
                                <RecentEncounterRow
                                    encounter={encounter}
                                    onPress={() => props.onOpenEncounter?.(encounter.id)}
                                />
                            </Fragment>
                        ))}
                    </View>
                </View>
            )}
        </ScreenFrame>
    );
}

interface ProgressRingProps {
    percent: number;
}

/** Circular progress of the running transcription, on the progress tile. */
function ProgressRing({ percent }: ProgressRingProps): React.JSX.Element {
    const size = 44;
    const radius = 18;
    const stroke = 5;
    const circumference = 2 * Math.PI * radius;
    const ratio = Math.min(1, Math.max(0, percent / 100));

    return (
        <Svg width={size} height={size} accessibilityElementsHidden importantForAccessibility="no">
            <Circle
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={PaperInk.WHITE}
                strokeOpacity={0.7}
                strokeWidth={stroke}
            />
            <Circle
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={PaperInk.PROGRESS}
                strokeWidth={stroke}
                strokeLinecap="round"
                strokeDasharray={`${circumference * ratio} ${circumference}`}
                transform={`rotate(-90 ${size / 2} ${size / 2})`}
            />
        </Svg>
    );
}

interface RecentEncounterRowProps {
    encounter: EncounterPreview;
    onPress: () => void;
}

/** One recent encounter: subject avatar and name in the subject's color, date, excerpt, out-of-habit badge. */
function RecentEncounterRow({ encounter, onPress }: RecentEncounterRowProps): React.JSX.Element {
    const { LL } = useLocalization();
    const subjectColor = SubjectColor.of(encounter.patientName);

    return (
        <Pressable
            onPress={onPress}
            accessibilityRole="button"
            style={({ pressed }) => [STYLES.recentRow, pressed && STYLES.recentPressed]}
        >
            <Text style={[STYLES.avatar, subjectColor.getAvatarStyle()]}>{encounter.getInitial()}</Text>
            <View style={STYLES.recentTexts}>
                <View style={STYLES.recentHead}>
                    <Text style={[STYLES.recentName, { color: subjectColor.foreground }]} numberOfLines={1}>
                        {encounter.patientName}
                    </Text>
                    <Text style={STYLES.recentWhen}>{encounter.when}</Text>
                </View>
                <Text style={STYLES.recentExcerpt} numberOfLines={1}>
                    {encounter.excerpt}
                </Text>
                {encounter.nbOutOfHabit > 0 ? (
                    <View style={STYLES.badge}>
                        <View style={STYLES.badgeDot} />
                        <Text style={STYLES.badgeText}>{LL.homeScreen.outOfHabit({ count: encounter.nbOutOfHabit })}</Text>
                    </View>
                ) : null}
            </View>
        </Pressable>
    );
}

const STYLES = StyleSheet.create({
    avatar: {
        width: 40,
        height: 40,
        borderRadius: 20,
        overflow: 'hidden',
        fontSize: 16,
        fontWeight: '700',
        textAlign: 'center',
        lineHeight: 40,
    },
    badge: {
        alignSelf: 'flex-start',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        marginTop: 4,
        paddingHorizontal: 8,
        paddingVertical: 2,
        borderRadius: 10,
        backgroundColor: PaperInk.OCHRE_SOFT,
    },
    badgeDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: PaperInk.OCHRE },
    badgeText: { fontSize: 11, fontWeight: '700', color: PaperInk.OCHRE_INK },
    dimmed: { opacity: 0.6 },
    flex: { flex: 1, gap: 4 },
    hero: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 18,
        padding: 22,
        borderRadius: Metric.RADIUS_HERO,
        backgroundColor: PaperInk.INK,
        shadowColor: PaperInk.INK,
        shadowOpacity: 0.28,
        shadowRadius: 15,
        shadowOffset: { width: 0, height: 14 },
        elevation: 6,
    },
    heroPressed: { backgroundColor: PaperInk.INK_PRESSED, transform: [{ scale: 0.98 }], shadowOpacity: 0.16 },
    heroDetail: { fontSize: 13, lineHeight: 18, color: PaperInk.LINE_STRONG },
    heroTitle: { fontSize: 21, fontWeight: '700', letterSpacing: -0.2, color: PaperInk.WHITE },
    link: { fontSize: 15, fontWeight: '600', color: PaperInk.ACCENT },
    muted: { fontSize: 13, lineHeight: 18, color: PaperInk.TEXT_MUTED },
    recentCard: {
        borderRadius: 26,
        overflow: 'hidden',
        backgroundColor: PaperInk.CARD,
        shadowColor: PaperInk.INK,
        shadowOpacity: 0.05,
        shadowRadius: 3,
        shadowOffset: { width: 0, height: 1 },
        elevation: 1,
    },
    recentExcerpt: { fontSize: 14, color: PaperInk.TEXT_MUTED },
    recentHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 },
    recentName: { flexShrink: 1, fontSize: 16, fontWeight: '700' },
    recentPressed: { backgroundColor: PaperInk.PAPER },
    recentRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 68,
        paddingHorizontal: Metric.GUTTER,
        paddingVertical: 10,
    },
    recentTexts: { flex: 1, minWidth: 0, gap: 3 },
    recentWhen: { fontSize: 13, color: PaperInk.TEXT_MUTED },
    recordDot: { width: 30, height: 30, borderRadius: 15, backgroundColor: PaperInk.RECORD },
    recordDotPressed: { width: 34, height: 34, borderRadius: 17 },
    recordOuterPressed: { borderColor: 'rgba(217,58,43,0.45)' },
    recordOuter: {
        width: 84,
        height: 84,
        borderRadius: 42,
        backgroundColor: PaperInk.CARD,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 6,
        borderColor: 'rgba(255,255,255,0.16)',
    },
    runningInk: { color: PaperInk.PROGRESS_INK },
    section: { gap: 10 },
    sectionHead: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: 4,
    },
    sectionPadded: { paddingHorizontal: 4 },
    sectionTitle: { fontSize: 20, fontWeight: '800', color: PaperInk.TEXT },
    seeAll: {
        minHeight: Metric.TOUCH,
        paddingTop: 12,
        fontSize: 15,
        fontWeight: '600',
        color: PaperInk.TEXT,
        textDecorationLine: 'underline',
    },
    separator: { height: 1, marginLeft: Metric.GUTTER, backgroundColor: PaperInk.LINE },
    setup: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    strong: { fontSize: 15, fontWeight: '600', color: PaperInk.TEXT },
    tile: { flex: 1, gap: 12, padding: 16, borderRadius: 26 },
    tileDetail: { fontSize: 13, opacity: 0.85 },
    tileIcon: {
        width: 44,
        height: 44,
        borderRadius: 22,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'rgba(255,255,255,0.7)',
    },
    tileRunning: { backgroundColor: PaperInk.PROGRESS_SOFT },
    tileTexts: { gap: 2 },
    tileTitle: { fontSize: 15, fontWeight: '700' },
    tiles: { flexDirection: 'row', gap: 12 },
    tileWaiting: { backgroundColor: PaperInk.PENDING_SOFT },
    waitingInk: { color: PaperInk.PENDING_INK },
});
