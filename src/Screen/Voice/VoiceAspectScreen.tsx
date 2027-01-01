import type React from 'react';
import { NavigationBar, ScreenFrame } from '@/Components';
import { useLocalization } from '@/Localization';
import type { AspectView } from '@/ViewModel/Voice/History/Value/AspectView';
import { VoiceAspectExplanation } from './VoiceAspectExplanation';

interface Props {
    aspect: AspectView;
    onOpenEncounter?: (encounterId: string) => void;
    onBack?: () => void;
}

/** One aspect of the voice opened from the history; its own frame, so that it opens scrolled to the top. */
export function VoiceAspectScreen({ aspect, onOpenEncounter, onBack }: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <ScreenFrame>
            <NavigationBar backLabel={LL.voiceHistory.open()} onBack={onBack} />
            <VoiceAspectExplanation aspect={aspect} onOpenEncounter={onOpenEncounter} />
        </ScreenFrame>
    );
}
