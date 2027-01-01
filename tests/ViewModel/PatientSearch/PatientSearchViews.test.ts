import { NoticeKind } from '@/ViewModel/PatientSearch/Value/NoticeKind';
import { NoticeView } from '@/ViewModel/PatientSearch/Value/NoticeView';
import { PatientSearchScreenView } from '@/ViewModel/PatientSearch/Value/PatientSearchScreenView';
import { StartView } from '@/ViewModel/PatientSearch/Value/StartView';
import type { SearchResultView } from '@/ViewModel/PatientSearch/Value/SearchResultView';
import { SearchResultTarget } from '@/ViewModel/PatientSearch/Value/SearchResultTarget';
import { SearchResultListView } from '@/ViewModel/PatientSearch/Value/SearchResultListView';

const passageOf = (chunkId: string): SearchResultView =>
    ({
        target: new SearchResultTarget(chunkId, 'enc-1', 0),
        dateLabel: '',
        speakerLabel: '',
        quote: 'words',
        badgeLabel: '',
        isExactMatch: false,
        openLabel: '',
    }) as unknown as SearchResultView;

const PASSAGES = [
    passageOf('chunk-1'),
    passageOf('chunk-2'),
    passageOf('chunk-3'),
    passageOf('chunk-4'),
    passageOf('chunk-5'),
];

const passagesViewOf = (remainingLabel: string | null = 'See 2 more passages'): SearchResultListView =>
    new SearchResultListView('title', null, PASSAGES, remainingLabel);


describe('SearchResultListView', () => {
    it('lists only the first three passages while collapsed', () => {
        const visible = passagesViewOf().getVisiblePassages(false);

        expect(visible.map((passage) => passage.target.chunkId)).toEqual(['chunk-1', 'chunk-2', 'chunk-3']);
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

describe('PatientSearchScreenView', () => {
    it('keeps the field usable on the start', () => {
        const start = new StartView('title', 'subtitle', 'suggestions', [], 'note');

        expect(new PatientSearchScreenView('back', 'placeholder', start).isFieldEnabled()).toBe(true);
    });

    it.each([
        [NoticeKind.Empty, true],
        [NoticeKind.Failure, true],
        [NoticeKind.ModelUnavailable, false],
    ])('on the %s notice, field usable: %s', (noticeKind, isFieldEnabled) => {
        const notice = new NoticeView(noticeKind, 'title', 'body');

        expect(new PatientSearchScreenView('back', 'placeholder', notice).isFieldEnabled()).toBe(isFieldEnabled);
    });
});
