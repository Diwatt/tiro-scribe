import { DevConsoleTab, DevConsoleTabKey } from '@/DevConsole/Screen/DevConsoleTab';

describe(DevConsoleTab, () => {
    it('getByKey returns the tab with that key', () => {
        expect(DevConsoleTab.getByKey(DevConsoleTabKey.E2e).label).toBe('E2E');
    });

    it('organizes the console in four workflow tabs, Setup first', () => {
        expect(DevConsoleTab.ALL.map((tab) => tab.label)).toEqual(['Setup', 'Pipeline', 'Bench', 'E2E']);
        expect(DevConsoleTab.ALL[0].key).toBe(DevConsoleTabKey.Setup);
    });

    it('getByKey falls back to the first tab for an unknown key', () => {
        expect(DevConsoleTab.getByKey('unknown' as DevConsoleTabKey)).toBe(DevConsoleTab.ALL[0]);
    });
});
