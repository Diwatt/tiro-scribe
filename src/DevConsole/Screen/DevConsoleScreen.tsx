import { observer } from '@legendapp/state/react';
import { useLocalSearchParams } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Snackbar } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LargeTitle, RoundIconButton, SegmentedControl } from '@/Components';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { RoutePath } from '@/Navigation';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';
import { DevOverlaySwitch } from '../Overlay/DevOverlaySwitch';
import { FixtureIngestState } from '../State/FixtureIngestState';
import { TherapistEnrollmentState } from '../State/TherapistEnrollmentState';
import { BenchTab } from './BenchTab';
import { DevConsoleTab, DevConsoleTabKey } from './DevConsoleTab';
import { E2eTab } from './E2eTab';
import { SetupTab } from './SetupTab';
import { StepRunTab } from './StepRunTab';

export const DevConsoleScreen = observer(function DevConsoleScreen(): React.JSX.Element {
    const insets = useSafeAreaInsets();
    const appRouter = Container.get(AppRouter);
    const fixtureIngest = Container.get(FixtureIngestState);
    const therapistEnrollment = Container.get(TherapistEnrollmentState);

    const searchParams = useLocalSearchParams<{ autorun?: string }>();
    const isSmokeAutorun = searchParams.autorun === '1' || searchParams.autorun === 'smoke';
    const [activeTabKey, setActiveTabKey] = React.useState<DevConsoleTabKey>(() =>
        isSmokeAutorun ? DevConsoleTabKey.Bench : DevConsoleTabKey.Setup,
    );
    const enrollment = therapistEnrollment.state$.get();
    const notification =
        activeTabKey === DevConsoleTabKey.Setup
            ? (enrollment.notification ?? fixtureIngest.state$.get().notification)
            : fixtureIngest.state$.get().notification;
    const activeTabIndex = DevConsoleTab.ALL.findIndex((tab) => tab.key === activeTabKey);

    // SAFETY: deep links open the console with an empty history (back would
    // strand the user there): back always lands on home.
    const handleGoBack = (): void => appRouter.replace(RoutePath.HOME);
    const handleTabChange = (index: number): void => setActiveTabKey(DevConsoleTab.ALL[index].key);
    const handleDismissNotification = (): void => {
        fixtureIngest.dismissNotification();
        therapistEnrollment.dismissNotification();
    };

    return (
        <View style={STYLES.container}>
            <View style={[STYLES.header, { paddingTop: insets.top + Metric.SCREEN_TOP }]}>
                {/* SAFETY: the switch sits on the left, next to the back button, on purpose: the top-right
                 * corner is taken by the overlay pill and the dev client FAB, both
                 * swallow touches there. */}
                <View style={STYLES.headerRow}>
                    <RoundIconButton icon={ChevronLeft} label="Back" onPress={handleGoBack} />
                    <DevOverlaySwitch />
                </View>
                <LargeTitle title="Dev Console" subtitle={DevConsoleTab.getByKey(activeTabKey).description} isCompact />
                <SegmentedControl
                    options={DevConsoleTab.ALL.map((tab) => tab.label)}
                    selectedIndex={activeTabIndex}
                    onChange={handleTabChange}
                    label="Dev console tabs"
                />
            </View>

            <ScrollView style={STYLES.content} contentContainerStyle={STYLES.contentContainer} keyboardShouldPersistTaps="handled">
                {activeTabKey === DevConsoleTabKey.Setup && <SetupTab onResetDone={() => appRouter.replace(RoutePath.ROOT)} />}

                {activeTabKey === DevConsoleTabKey.Pipeline && <StepRunTab />}

                {activeTabKey === DevConsoleTabKey.Bench && <BenchTab isSmokeAutorun={isSmokeAutorun} />}

                {activeTabKey === DevConsoleTabKey.E2e && <E2eTab />}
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
        backgroundColor: PaperInk.PAPER,
        flex: 1,
    },
    content: {
        flex: 1,
    },
    contentContainer: {
        gap: 14,
        padding: Metric.GUTTER,
        paddingBottom: 32,
    },
    header: {
        backgroundColor: PaperInk.PAPER,
        borderBottomColor: PaperInk.LINE,
        borderBottomWidth: StyleSheet.hairlineWidth,
        gap: 12,
        paddingBottom: 12,
        paddingHorizontal: Metric.GUTTER,
    },
    headerRow: {
        alignItems: 'center',
        flexDirection: 'row',
        gap: 12,
    },
});
