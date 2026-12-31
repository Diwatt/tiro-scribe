import { Container } from '@/Core/Container';
import { ActivityStatus } from '@/Entity';
import { ActivityStatusMapping } from '@/Components/Status/ActivityStatusMapping';
import { StatusState } from '@/Components/Status/StatusState';
import { getThemeColorsForStatusState } from '@/theme/AppTheme';
import type { ExtendedTheme } from '@/theme/AppTheme';
import { ActivityBarState } from '@/ViewModel/Activity/ActivityBarState';

// minimal fake theme containing the required color sections
const fakeTheme = {
    colors: {
        statusProcessing: { background: '', text: '', accent: '', iconBackground: '', shadowColor: '' },
        statusIdle: { background: '', text: '', accent: '', iconBackground: '', shadowColor: '' },
        statusWarning: { background: '', text: '', accent: '', iconBackground: '', shadowColor: '' },
        statusError: { background: '', text: '', accent: '', iconBackground: '', shadowColor: '' },
    },
} as unknown as ExtendedTheme;

describe('GlobalActivityBar helpers', () => {
    it.each([
        [ActivityStatus.Pending, StatusState.Processing, 'statusProcessing'],
        [ActivityStatus.Success, StatusState.Ready, 'statusIdle'],
        [ActivityStatus.Warning, StatusState.Warning, 'statusWarning'],
        [ActivityStatus.Error, StatusState.Error, 'statusError'],
    ])('maps %s onto the shared %s colour section', (status, state, colorsKey) => {
        const expected = (fakeTheme.colors as Record<string, unknown>)[colorsKey];

        expect(ActivityStatusMapping.get(status)).toBe(state);
        expect(getThemeColorsForStatusState(fakeTheme, state)).toBe(expected);
    });

    it('maps the Ready status onto the idle section', () => {
        expect(ActivityStatusMapping.get(ActivityStatus.Ready)).toBe(StatusState.Ready);
    });
});

// additional component behaviour tests

describe('GlobalActivityBar component', () => {
    // Declare `globalActivityStatus` at the top level for shared access
    let globalActivityStatus: ActivityBarState;

    beforeEach(() => {
        // Register a fresh instance so Container.get(ActivityBarState) works in each test
        Container.register(ActivityBarState, () => new ActivityBarState(), true);
        globalActivityStatus = Container.get(ActivityBarState) as ActivityBarState;
    });

    it('renders hidden bar when store has no active status', () => {
        const { status, message, icon } = globalActivityStatus.readFromStore();
        expect(status).toBe(ActivityStatus.Ready);
        expect(message).toBe('');
        expect(icon).toBeUndefined();
    });

    it('renders message from store when status present', () => {
        globalActivityStatus.setStatus(ActivityStatus.Pending, 'Downloading');
        const { status, message } = globalActivityStatus.readFromStore();
        expect(status).toBe(ActivityStatus.Pending);
        expect(message).toBe('Downloading');
    });

    it('renders custom icon from store when provided', () => {
        globalActivityStatus.setStatus(ActivityStatus.Pending, 'Downloading', '⭐');
        const { icon } = globalActivityStatus.readFromStore();
        expect(icon).toBe('⭐');
    });
});
