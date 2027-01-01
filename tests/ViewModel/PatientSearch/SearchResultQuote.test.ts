import { SearchResultQuote } from '@/ViewModel/PatientSearch/Value/SearchResultQuote';
import { SearchResultSegment } from '@/ViewModel/PatientSearch/Value/SearchResultSegment';

describe('SearchResultQuote', () => {
    const collapsed = [new SearchResultSegment('…Marc…', true)];
    const full = [new SearchResultSegment('Son nom, Marc, est revenu.', true)];
    const quote = new SearchResultQuote(collapsed, full, true);

    it('renders the window while the card stays closed', () => {
        expect(quote.getSegments(false)).toBe(collapsed);
    });

    it('renders the whole passage once the reader opens it', () => {
        expect(quote.getSegments(true)).toBe(full);
    });
});
