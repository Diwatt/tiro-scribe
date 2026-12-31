import type React from 'react';
import { Fragment } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SectionLabel, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import type { QueuedEncounterView } from '@/ViewModel/Queue/Value/QueuedEncounterView';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    encounters: readonly QueuedEncounterView[];
    /** Present only while a resume is wired: the interrupted rows then show
     * the action, they stay plain otherwise. */
    onResume?: (id: string) => void;
    onOpen?: (id: string) => void;
}

/** The encounters still waiting: their interrupted state and the resume action. */
export function QueueWaitingEncounters(props: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <>
            <SectionLabel label={LL.queue.next()} />
            <View style={STYLES.list}>
                {props.encounters.map((encounter, index) => (
                    <Fragment key={encounter.id}>
                        {index > 0 ? <View style={STYLES.separator} /> : null}
                        <Pressable
                            onPress={props.onOpen === undefined ? undefined : () => props.onOpen?.(encounter.id)}
                            accessibilityRole={props.onOpen === undefined ? undefined : 'button'}
                            style={({ pressed }) => [STYLES.row, pressed && STYLES.pressed]}
                        >
                            <View
                                style={[
                                    STYLES.dot,
                                    encounter.isReadable && STYLES.dotReadable,
                                    encounter.isInterrupted() && STYLES.dotInterrupted,
                                ]}
                            />
                            <View style={STYLES.flex}>
                                <Text style={STYLES.label}>{encounter.label}</Text>
                                <Text style={[STYLES.muted, encounter.isInterrupted() && STYLES.interrupted]}>
                                    {encounter.isInterrupted()
                                        ? LL.queue.interrupted({ percent: encounter.interruptedPercent })
                                        : encounter.detail}
                                </Text>
                            </View>
                            {props.onResume !== undefined && encounter.isInterrupted() ? (
                                <Pressable
                                    onPress={() => props.onResume?.(encounter.id)}
                                    accessibilityRole="button"
                                    style={({ pressed }) => [STYLES.resume, pressed && STYLES.pressed]}
                                >
                                    <Text style={STYLES.resumeText}>{LL.queue.resume()}</Text>
                                </Pressable>
                            ) : null}
                        </Pressable>
                    </Fragment>
                ))}
            </View>
        </>
    );
}

const STYLES = StyleSheet.create({
    dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: PaperInk.OCHRE },
    dotInterrupted: { backgroundColor: PaperInk.DANGER },
    dotReadable: { backgroundColor: PaperInk.PROGRESS },
    flex: { flex: 1, gap: 2 },
    interrupted: { color: PaperInk.DANGER_INK },
    label: { fontSize: 16, color: PaperInk.TEXT },
    list: { borderRadius: 22, overflow: 'hidden', backgroundColor: PaperInk.CARD },
    muted: { fontSize: 13, lineHeight: 18, color: PaperInk.TEXT_MUTED },
    pressed: { opacity: 0.7 },
    resume: {
        minHeight: 36,
        justifyContent: 'center',
        paddingHorizontal: 14,
        borderRadius: 18,
        backgroundColor: PaperInk.DANGER_SOFT,
    },
    resumeText: { fontSize: 14, fontWeight: '600', color: PaperInk.DANGER_INK },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 60,
        paddingHorizontal: 16,
        paddingVertical: 8,
    },
    separator: { height: 1, marginLeft: 16, backgroundColor: PaperInk.LINE },
});
