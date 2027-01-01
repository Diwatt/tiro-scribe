import { PassageQuote } from '@/ViewModel/PatientSearch/Value/PassageQuote';
import { PassageSegment } from '@/ViewModel/PatientSearch/Value/PassageSegment';

describe('PassageQuote', () => {
    const collapsed = [new PassageSegment('…Marc…', true)];
    const full = [new PassageSegment('Son nom, Marc, est revenu.', true)];
    const quote = new PassageQuote(collapsed, full, true);

    it('renders the window while the card stays closed', () => {
        expect(quote.getSegments(false)).toBe(collapsed);
    });

    it('renders the whole passage once the reader opens it', () => {
        expect(quote.getSegments(true)).toBe(full);
    });
});
