import { SubjectAskView } from '@/ViewModel/SubjectSearch/Value/SubjectAskView';
import type { SubjectPassageView } from '@/ViewModel/SubjectSearch/Value/SubjectPassageView';
import { SubjectPassagesView } from '@/ViewModel/SubjectSearch/Value/SubjectPassagesView';

const passageOf = (chunkId: string): SubjectPassageView =>
    ({
        chunkId,
        encounterId: 'enc-1',
        startMs: 0,
        dateLabel: '',
        speakerLabel: '',
        quote: 'words',
        timestampLabel: '',
        badgeLabel: '',
        isExactMatch: false,
        openLabel: '',
    }) as unknown as SubjectPassageView;

const PASSAGES = [
    passageOf('chunk-1'),
    passageOf('chunk-2'),
    passageOf('chunk-3'),
    passageOf('chunk-4'),
    passageOf('chunk-5'),
];

const passagesViewOf = (remainingLabel: string | null = 'See 2 more passages'): SubjectPassagesView =>
    new SubjectPassagesView('question', 'summary', null, 'intro', PASSAGES, remainingLabel, 'Evolution', 'note');

const askView = new SubjectAskView('title', 'subtitle', 'placeholder', [], 'examples', 'Search', 'note');

describe('SubjectPassagesView', () => {
    it('lists only the first three passages while collapsed', () => {
        const visible = passagesViewOf().getVisiblePassages(false);

        expect(visible.map((passage) => passage.chunkId)).toEqual(['chunk-1', 'chunk-2', 'chunk-3']);
    });

    it('lists every passage once expanded', () => {
        const visible = passagesViewOf().getVisiblePassages(true);

        expect(visible).toHaveLength(5);
    });

    it('offers the remaining label while collapsed', () => {
        expect(passagesViewOf().getRemainingLabel(false)).toBe('See 2 more passages');
    });

    it('hides the remaining label once expanded', () => {
        expect(passagesViewOf().getRemainingLabel(true)).toBeNull();
    });

    it('hides the remaining label when every passage already fits', () => {
        expect(passagesViewOf(null).getRemainingLabel(false)).toBeNull();
    });
});

describe('SubjectAskView', () => {
    it('enables the search on a question carrying words', () => {
        expect(askView.isSearchEnabled('their sister')).toBe(true);
    });

    it('disables the search on a blank question', () => {
        expect(askView.isSearchEnabled('   ')).toBe(false);
    });
});
