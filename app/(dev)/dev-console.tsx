import type React from 'react';
import type { ComponentType } from 'react';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Text } from '@/Components';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import { ENTITY_CLASSES } from '@/Entity';
import { RoutePath } from '@/Navigation';
import { Cryptography, DatabaseKeyfileStore } from '@/Security';
import { UnlockState } from '@/ViewModel/Start/Unlock/UnlockState';
import { PaperInk } from '@/theme/PaperInk';
import { ErrorMessage } from '@/Exception';

export default function DevConsoleRoute(): React.JSX.Element {
    return <DevConsoleLoader />;
}

/**
 * Dev console route (dev builds only). Deep links skip the GateScreen boot, so the route opens the database itself;
 * a locked vault (cold deep link) routes through the boot gate unlock and lands back here.
 * Metro blocks this file from release bundles (metro.config.js, proved by `pnpm proof:bundle`).
 */
function DevConsoleLoader(): React.JSX.Element {
    const [devConsoleScreen, setDevConsoleScreen] = useState<ComponentType | null>(null);
    const [failureMessage, setFailureMessage] = useState<string | null>(null);

    useEffect(() => {
        const bootstrap = async (): Promise<void> => {
            // Reuse the in-memory key after a normal unlock; route a locked vault
            // through the boot gate unlock; create a key on a fresh install.
            let databaseKey = '';
            try {
                databaseKey = Database.getDatabaseKey();
            } catch {
                if (await Container.get(DatabaseKeyfileStore).exists()) {
                    // cold deep link skipped the boot gate: unlock there, then land back here
                    Container.get(UnlockState).postUnlockRoute$.set(RoutePath.DEV_CONSOLE);
                    Container.get(AppRouter).replace(RoutePath.ROOT);
                    return;
                }
                databaseKey = Container.get(Cryptography).randomKey(32);
            }

            await Database.initialize({ entities: ENTITY_CLASSES, dbKey: databaseKey });
            // SAFETY: dynamic import on purpose: Metro blocks the DevConsole graph from release bundles.
            const devConsole = await import('../../src/DevConsole');
            setDevConsoleScreen(devConsole.DevConsoleScreen);
        };
        bootstrap().catch((error: unknown) => {
            setFailureMessage(ErrorMessage.describe(error));
        });
    }, []);

    if (failureMessage != null) {
        return (
            <View style={STYLES.centered}>
                <Text style={STYLES.failure}>{failureMessage}</Text>
            </View>
        );
    }

    if (devConsoleScreen == null) {
        return (
            <View style={STYLES.centered}>
                <ActivityIndicator size="large" color={PaperInk.PROGRESS} />
            </View>
        );
    }

    const Screen = devConsoleScreen;

    return <Screen />;
}

const STYLES = StyleSheet.create({
    centered: {
        alignItems: 'center',
        backgroundColor: PaperInk.PAPER,
        flex: 1,
        justifyContent: 'center',
    },
    failure: {
        color: PaperInk.DANGER_INK,
        fontSize: 13,
        marginHorizontal: 24,
        textAlign: 'center',
    },
});
