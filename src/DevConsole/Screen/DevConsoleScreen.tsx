import { observer } from '@legendapp/state/react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IconButton, SegmentedButtons, Snackbar, Surface, Text, useTheme } from 'react-native-paper';
import { Container } from '@/Core/Container';
import type { ExtendedTheme } from '@/theme/AppTheme';
import { DevOverlaySwitch } from '../Overlay/DevOverlaySwitch';
import { FixtureIngestState } from '../State/FixtureIngestState';
import { TherapistEnrollmentState } from '../State/TherapistEnrollmentState';
import { BenchmarkTab } from './BenchmarkTab';
import { DevConsoleTab, DevConsoleTabKey } from './DevConsoleTab';
import { E2eTab } from './E2eTab';
import { EnrollmentTab } from './EnrollmentTab';
import { IngestTab } from './IngestTab';

export const DevConsoleScreen = observer(function DevConsoleScreen(): React.JSX.Element {
    const theme = useTheme<ExtendedTheme>();
    const insets = useSafeAreaInsets();
    const router = useRouter();
    const fixtureIngest = Container.get(FixtureIngestState);
    const therapistEnrollment = Container.get(TherapistEnrollmentState);

    const searchParams = useLocalSearchParams<{ autorun?: string }>();
    const isAsrAutorun = searchParams.autorun === 'asr';
    const isSmokeAutorun = searchParams.autorun === '1' || searchParams.autorun === 'smoke';
    const [activeTabKey, setActiveTabKey] = React.useState<DevConsoleTabKey>(() =>
        isAsrAutorun || isSmokeAutorun ? DevConsoleTabKey.Benchmark : DevConsoleTabKey.Psy,
    );
    const enrollment = therapistEnrollment.state$.get();
    const notification = activeTabKey === DevConsoleTabKey.Psy ? enrollment.notification : fixtureIngest.state$.get().notification;

    const handleGoBack = (): void => router.back();
    const handleTabChange = (value: string): void => setActiveTabKey(value as DevConsoleTabKey);
    const handleDismissNotification = (): void => {
        fixtureIngest.dismissNotification();
        therapistEnrollment.dismissNotification();
    };

    return (
        <View style={[STYLES.container, { backgroundColor: theme.colors.background }]}>
            <Surface style={[STYLES.header, { paddingTop: insets.top + 8 }]} elevation={1}>
                {/* SAFETY: the switch sits left of the title on purpose: the top-right
                 * corner is taken by the overlay pill and the dev client FAB, both
                 * swallow touches there. */}
                <View style={STYLES.headerRow}>
                    <IconButton icon="arrow-left" onPress={handleGoBack} />
                    <DevOverlaySwitch />
                    <Text variant="titleLarge" style={STYLES.headerTitle}>
                        Dev Console
                    </Text>
                </View>
                <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                    {DevConsoleTab.getByKey(activeTabKey).description}
                </Text>
            </Surface>

            <View style={STYLES.tabs}>
                <SegmentedButtons
                    value={activeTabKey}
                    onValueChange={handleTabChange}
                    buttons={DevConsoleTab.ALL.map((tab) => ({ value: tab.key, label: tab.label }))}
                />
            </View>

            <ScrollView style={STYLES.content} contentContainerStyle={STYLES.contentContainer} keyboardShouldPersistTaps="handled">
                {activeTabKey === DevConsoleTabKey.E2e && <E2eTab />}

                {activeTabKey === DevConsoleTabKey.Psy && <EnrollmentTab />}

                {activeTabKey === DevConsoleTabKey.Benchmark && <BenchmarkTab isAsrAutorun={isAsrAutorun} isSmokeAutorun={isSmokeAutorun} />}

                {activeTabKey === DevConsoleTabKey.Ingest && <IngestTab />}
            </ScrollView>

            <Snackbar
                visible={notification != null}
                onDismiss={handleDismissNotification}
                duration={3000}
                action={{ label: 'Dismiss', onPress: handleDismissNotification }}
            >
                {notification?.message ?? ''}
            </Snackbar>
        </View>
    );
});

const STYLES = StyleSheet.create({
    container: {
        flex: 1,
    },
    content: {
        flex: 1,
    },
    contentContainer: {
        gap: 16,
        padding: 16,
        paddingBottom: 32,
    },
    header: {
        paddingHorizontal: 8,
        paddingBottom: 12,
    },
    headerRow: {
        alignItems: 'center',
        flexDirection: 'row',
    },
    headerTitle: {
        flex: 1,
    },
    tabs: {
        paddingHorizontal: 16,
        paddingTop: 8,
    },
});
