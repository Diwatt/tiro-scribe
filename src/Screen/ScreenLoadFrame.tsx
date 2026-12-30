import type React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { PaperInk } from '@/theme/PaperInk';
import type { ScreenLoad } from '@/ViewModel/ScreenLoad/ScreenLoad';
import { ScreenLoadVerdict } from '@/ViewModel/ScreenLoad/ScreenLoadVerdict';
import { LoadFailureScreen } from './LoadFailureScreen';

interface Props<TView> {
    load: ScreenLoad<TView>;
    onRetry: () => void;
    onBack: () => void;
    children: (view: TView) => React.JSX.Element;
}

/** The shared frames of a route's load state: a spinner while loading, the
 * failure screen with retry and back, else its ready view. */
export function ScreenLoadFrame<TView>({ load, onRetry, onBack, children }: Props<TView>): React.JSX.Element {
    switch (load.verdict) {
        case ScreenLoadVerdict.Loading:
            return (
                <View style={STYLES.centered}>
                    <ActivityIndicator size="large" color={PaperInk.PROGRESS} />
                </View>
            );
        case ScreenLoadVerdict.Failed:
            return <LoadFailureScreen message={load.message} onRetry={onRetry} onBack={onBack} />;
        case ScreenLoadVerdict.Ready:
            return children(load.view);
    }
}

const STYLES = StyleSheet.create({
    centered: { alignItems: 'center', backgroundColor: PaperInk.PAPER, flex: 1, justifyContent: 'center' },
});
