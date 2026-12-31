import { observer } from '@legendapp/state/react';
import { usePathname } from 'expo-router';
import { Terminal } from 'lucide-react-native';
import type React from 'react';
import { useRef } from 'react';
import { Dimensions, PanResponder, StyleSheet, useWindowDimensions, View } from 'react-native';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { RoutePath } from '@/Navigation';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';
import { DevOverlayState } from './DevOverlayState';

/**
 * DevConsoleLauncher - the floating button that opens the dev console from
 * any screen. It ships only in dev builds (the DevConsole graph is
 * Metro-blocked from release bundles) and hides while the console is the
 * current route. Drag it anywhere: the position persists across launches;
 * a tap without drag still opens the console.
 */
export const DevConsoleLauncher = observer(function DevConsoleLauncher(): React.JSX.Element | null {
    const appRouter = Container.get(AppRouter);
    const pathname = usePathname();
    const overlayState = Container.get(DevOverlayState);
    const position = overlayState.launcherPosition$.get();
    const { width: windowWidth } = useWindowDimensions();
    const dragRef = useRef({ startX: 0, startY: 0, hasMoved: false });
    const positionRef = useRef(position);
    positionRef.current = position;

    const panResponder = useRef(
        PanResponder.create({
            onStartShouldSetPanResponder: () => true,
            onMoveShouldSetPanResponder: () => true,
            onPanResponderGrant: () => {
                const current = positionRef.current;
                const { width, height } = Dimensions.get('window');
                dragRef.current = {
                    startX: current?.x ?? width - Metric.TOUCH - 12,
                    startY: current?.y ?? 104,
                    hasMoved: false,
                };
            },
            onPanResponderMove: (_event, gesture) => {
                if (Math.abs(gesture.dx) > 4 || Math.abs(gesture.dy) > 4) {
                    dragRef.current.hasMoved = true;
                }
                const { width, height } = Dimensions.get('window');
                overlayState.moveLauncherTo(
                    dragRef.current.startX + gesture.dx,
                    dragRef.current.startY + gesture.dy,
                    Metric.TOUCH,
                    width,
                    height,
                );
            },
            onPanResponderRelease: (_event, gesture) => {
                overlayState.persistLauncherPosition();
                if (!dragRef.current.hasMoved && Math.abs(gesture.dx) < 8 && Math.abs(gesture.dy) < 8) {
                    appRouter.open(RoutePath.DEV_CONSOLE);
                }
            },
        }),
    ).current;

    if (pathname === RoutePath.DEV_CONSOLE.getPath()) {
        return null;
    }

    return (
        <View
            testID="dev-console-launcher"
            accessibilityRole="button"
            accessibilityLabel="Dev console"
            {...panResponder.panHandlers}
            style={[
                STYLES.launcher,
                { left: position?.x ?? windowWidth - Metric.TOUCH - 12, top: position?.y ?? 104 },
            ]}
        >
            <Terminal size={20} color={PaperInk.INK} />
        </View>
    );
});

const STYLES = StyleSheet.create({
    launcher: {
        alignItems: 'center',
        backgroundColor: PaperInk.CARD,
        borderColor: PaperInk.LINE,
        borderRadius: Metric.TOUCH / 2,
        borderWidth: StyleSheet.hairlineWidth,
        elevation: 3,
        height: Metric.TOUCH,
        justifyContent: 'center',
        position: 'absolute',
        shadowColor: PaperInk.NIGHT,
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.12,
        shadowRadius: 6,
        width: Metric.TOUCH,
        zIndex: 999,
    },
});
