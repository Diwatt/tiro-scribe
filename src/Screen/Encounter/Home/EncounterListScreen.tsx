import type React from 'react';
import { StyleSheet } from 'react-native';
import { LargeTitle, NavigationBar, ScreenFrame, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import type { EncounterPreviewView } from '@/ViewModel/Encounter/List/Value/EncounterPreviewView';
import { PaperInk } from '@/theme/PaperInk';
import { EncounterRowList } from './EncounterRowList';

interface Props {
    previews: readonly EncounterPreviewView[];
    onBack?: () => void;
    onOpenEncounter: (id: string) => void;
}

/** Every encounter of the device, newest first, including the ones without an attributed subject. */
export function EncounterListScreen({ previews, onBack, onOpenEncounter }: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <ScreenFrame>
            <NavigationBar backLabel={LL.homeScreen.title()} onBack={onBack} />
            <LargeTitle title={LL.homeScreen.allEncounters()} />
            {previews.length === 0 ? (
                <Text style={STYLES.empty}>{LL.homeScreen.empty()}</Text>
            ) : (
                <EncounterRowList encounters={previews} onOpenEncounter={onOpenEncounter} />
            )}
        </ScreenFrame>
    );
}

const STYLES = StyleSheet.create({
    empty: { fontSize: 14, lineHeight: 20, color: PaperInk.TEXT_MUTED, paddingHorizontal: 4 },
});
