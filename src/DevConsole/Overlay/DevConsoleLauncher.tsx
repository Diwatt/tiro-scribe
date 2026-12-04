import { usePathname, useRouter } from 'expo-router';
import { Terminal } from 'lucide-react-native';
import type React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';

/**
 * DevConsoleLauncher - the floating button that opens the dev console from
 * any screen. It ships only in dev builds (the DevConsole graph is
 * Metro-blocked from release bundles) and hides while the console is the
 * current route. It sits below the overlay pill, out of the dev client FAB's
 * corner.
 */
export function DevConsoleLauncher(): React.JSX.Element | null {
    const router = useRouter();
    const pathname = usePathname();

    if (pathname === '/dev-console') {
        return null;
    }

    return (
        <Pressable
            testID="dev-console-launcher"
            accessibilityRole="button"
            accessibilityLabel="Dev console"
            onPress={() => router.push('/dev-console')}
            style={STYLES.launcher}
        >
            <Terminal size={20} color={PaperInk.INK} />
        </Pressable>
    );
}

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
        right: 12,
        shadowColor: PaperInk.NIGHT,
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.12,
        shadowRadius: 6,
        top: 104,
        width: Metric.TOUCH,
        zIndex: 999,
    },
});
