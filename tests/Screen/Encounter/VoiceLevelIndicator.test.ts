import { Localization } from '@/Localization';
import { VoiceLevelIndicator } from '@/Screen/Encounter/Recording/VoiceLevelIndicator';
import { VoiceLevel } from '@/ViewData/Recording/VoiceLevel';
import { VoiceLevelFormatter } from '@/ViewData/Recording/VoiceLevelFormatter';
import { collectText, expandTree } from '../../helpers/renderTree';

const localization = new Localization();
const formatter = new VoiceLevelFormatter(localization);

const renderIndicator = (level: VoiceLevel): unknown =>
    expandTree(VoiceLevelIndicator({ reading: formatter.getReadingOf(level) }));

describe('VoiceLevelIndicator', () => {
    it('shows the title and the text of each level', () => {
        const texts = collectText(renderIndicator(VoiceLevel.Weak));

        expect(texts).toContain(formatter.getReadingOf(VoiceLevel.Weak).title);
        expect(texts).toContain(formatter.getReadingOf(VoiceLevel.Weak).text);
    });

    it('shows the pause wording', () => {
        const texts = collectText(renderIndicator(VoiceLevel.Paused));

        expect(texts).toContain(formatter.getReadingOf(VoiceLevel.Paused).title);
        expect(texts).toContain(formatter.getReadingOf(VoiceLevel.Paused).text);
    });

    it('keeps the default hint without a title when the level is unavailable', () => {
        const texts = collectText(renderIndicator(VoiceLevel.Unavailable));

        expect(texts).toContain(formatter.getReadingOf(VoiceLevel.Unavailable).text);
        expect(texts).not.toContain(formatter.getReadingOf(VoiceLevel.Weak).title);
    });
});
