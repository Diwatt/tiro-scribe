import { Localization } from '@/Localization';
import { SubjectNoticeScreen } from '@/Screen/SubjectSearch/SubjectNoticeScreen';
import { SubjectNoticeKind } from '@/ViewModel/SubjectSearch/Value/SubjectNoticeKind';
import { SubjectNoticeFormatter } from '@/ViewModel/SubjectSearch/SubjectNoticeFormatter';

const localization = new Localization();
const LL = localization.getLL();
const display = new SubjectNoticeFormatter(localization);

const collectText = (node: unknown): string[] => {
    if (typeof node === 'string' || typeof node === 'number') {
        return [String(node)];
    }
    if (Array.isArray(node)) {
        return node.flatMap(collectText);
    }
    if (node !== null && typeof node === 'object' && 'props' in node) {
        return collectText((node as { props: { children?: unknown } }).props.children);
    }

    return [];
};

const hasProp = (node: unknown, prop: string, expected: string): boolean => {
    if (node === null || node === undefined || typeof node !== 'object') {
        return false;
    }
    if (Array.isArray(node)) {
        return node.some((child) => hasProp(child, prop, expected));
    }
    const element = node as { props?: Record<string, unknown> };
    if (element.props?.[prop] === expected) {
        return true;
    }

    return hasProp(element.props?.children, prop, expected);
};

describe('SubjectNoticeScreen', () => {
    it('shows the preparation state without any action', () => {
        const view = display.getPreparingView();
        const element = SubjectNoticeScreen({ view, onBack: jest.fn() });

        expect(collectText(element)).toEqual(
            expect.arrayContaining([LL.subjectSearch.preparingTitle(), LL.subjectSearch.preparingBody()]),
        );
        expect(hasProp(element, 'label', LL.shell.retry())).toBe(false);
        expect(hasProp(element, 'backLabel', LL.shell.back())).toBe(true);
    });

    it('shows the nothing-found state with its privacy note', () => {
        const view = display.getEmptyView(12);
        const element = SubjectNoticeScreen({ view, onBack: jest.fn() });

        expect(collectText(element)).toEqual(
            expect.arrayContaining([
                LL.subjectSearch.emptyTitle(),
                LL.subjectSearch.emptyBody({ count: 12 }),
                LL.subjectSearch.passagePrivacyNote(),
            ]),
        );
        expect(view.noticeKind).toBe(SubjectNoticeKind.Empty);
    });

    it('shows the single encounter state', () => {
        const view = display.getSingleEncounterView();
        const element = SubjectNoticeScreen({ view, onBack: jest.fn() });

        expect(collectText(element)).toEqual(
            expect.arrayContaining([LL.subjectSearch.singleTitle(), LL.subjectSearch.singleBody()]),
        );
        expect(view.noticeKind).toBe(SubjectNoticeKind.SingleEncounter);
    });

    it('shows the failure state with its retry action', () => {
        const view = display.getFailureView();
        const element = SubjectNoticeScreen({ view, onPrimaryAction: jest.fn(), onBack: jest.fn() });
        const footer = (element as unknown as { props: { footer?: unknown } }).props.footer;

        expect(collectText(element)).toEqual(
            expect.arrayContaining([LL.subjectSearch.failureTitle(), LL.subjectSearch.failureBody()]),
        );
        expect(hasProp(footer, 'label', LL.shell.retry())).toBe(true);
        expect(view.noticeKind).toBe(SubjectNoticeKind.Failure);
    });

    it('shows the unavailable model state with its retry action', () => {
        const view = display.getModelUnavailableView();
        const element = SubjectNoticeScreen({ view, onPrimaryAction: jest.fn(), onBack: jest.fn() });
        const footer = (element as unknown as { props: { footer?: unknown } }).props.footer;

        expect(collectText(element)).toEqual(
            expect.arrayContaining([
                LL.subjectSearch.modelUnavailableTitle(),
                LL.subjectSearch.modelUnavailableBody(),
            ]),
        );
        expect(hasProp(footer, 'label', LL.shell.retry())).toBe(true);
        expect(view.noticeKind).toBe(SubjectNoticeKind.ModelUnavailable);
    });
});
