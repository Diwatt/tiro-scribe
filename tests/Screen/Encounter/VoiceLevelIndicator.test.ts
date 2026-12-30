import { Localization } from '@/Localization';
import { VoiceLevelIndicator } from '@/Screen/Encounter/Recording/VoiceLevelIndicator';
import { VoiceLevel } from '@/ViewModel/Encounter/Recording/Value/VoiceLevel';
import { VoiceLevelFormatter } from '@/ViewModel/Encounter/Recording/VoiceLevelFormatter';
import { collectText, expandTree } from '../../helpers/renderTree';

const localization = new Localization();
const formatter = new VoiceLevelFormatter(localization);

const renderIndicator = (level: VoiceLevel): unknown =>
    expandTree(VoiceLevelIndicator({ reading: formatter.getView(level) }));

describe('VoiceLevelIndicator', () => {
    it('shows the title and the text of each level', () => {
        const texts = collectText(renderIndicator(VoiceLevel.Weak));

        expect(texts).toContain(formatter.getView(VoiceLevel.Weak).title);
        expect(texts).toContain(formatter.getView(VoiceLevel.Weak).text);
    });

    it('shows the pause wording', () => {
        const texts = collectText(renderIndicator(VoiceLevel.Paused));

        expect(texts).toContain(formatter.getView(VoiceLevel.Paused).title);
        expect(texts).toContain(formatter.getView(VoiceLevel.Paused).text);
    });

    it('keeps the default hint without a title when the level is unavailable', () => {
        const texts = collectText(renderIndicator(VoiceLevel.Unavailable));

        expect(texts).toContain(formatter.getView(VoiceLevel.Unavailable).text);
        expect(texts).not.toContain(formatter.getView(VoiceLevel.Weak).title);
    });
});
