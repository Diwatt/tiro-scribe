/**
 * Dev console route (dev builds only). Deep links skip the GateScreen boot, so the route opens the database itself;
 * Metro blocks this file from release bundles (metro.config.js, proved by `pnpm proof:bundle`).
 */

import type React from 'react';
import type { ComponentType } from 'react';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { ActivityIndicator, Text, useTheme } from 'react-native-paper';
import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import { ENTITY_CLASSES } from '@/Entity';
import { Cryptography, DatabaseKeyfile } from '@/Security';

export default function DevConsoleRoute(): React.JSX.Element {
    return <DevConsoleLoader />;
}

function DevConsoleLoader(): React.JSX.Element {
    const theme = useTheme();
    const [devConsoleScreen, setDevConsoleScreen] = useState<ComponentType | null>(null);
    const [failureMessage, setFailureMessage] = useState<string | null>(null);

    useEffect(() => {
        const bootstrap = async (): Promise<void> => {
            // Reuse the in-memory key after a normal unlock; refuse a locked vault; create a key on a fresh install.
            let databaseKey = '';
            try {
                databaseKey = Database.getDatabaseKey();
            } catch {
                if (await Container.get(DatabaseKeyfile).exists()) {
                    setFailureMessage('Database locked: unlock the app once before using the dev console.');
                    return;
                }
                databaseKey = Container.get(Cryptography).randomKey(32);
            }

            await Database.initialize({ entities: ENTITY_CLASSES, dbKey: databaseKey });
            // SAFETY: dynamic import on purpose: Metro blocks the DevConsole graph from release bundles.
            const devConsole = await import('../src/DevConsole');
            setDevConsoleScreen(devConsole.DevConsoleScreen);
        };
        bootstrap().catch((error: unknown) => {
            setFailureMessage(error instanceof Error ? error.message : String(error));
        });
    }, []);

    if (failureMessage != null) {
        return (
            <View style={[STYLES.centered, { backgroundColor: theme.colors.background }]}>
                <Text
                    variant="bodySmall"
                    style={{ color: theme.colors.error, textAlign: 'center', marginHorizontal: 24 }}
                >
                    {failureMessage}
                </Text>
            </View>
        );
    }

    if (devConsoleScreen == null) {
        return (
            <View style={[STYLES.centered, { backgroundColor: theme.colors.background }]}>
                <ActivityIndicator size="large" color={theme.colors.primary} />
            </View>
        );
    }

    const Screen = devConsoleScreen;

    return <Screen />;
}

const STYLES = StyleSheet.create({
    centered: {
        alignItems: 'center',
        flex: 1,
        justifyContent: 'center',
    },
});
