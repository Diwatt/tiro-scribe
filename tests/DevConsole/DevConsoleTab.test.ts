import { DevConsoleTab, DevConsoleTabKey } from '@/DevConsole/Screen/DevConsoleTab';

describe(DevConsoleTab, () => {
    it('getByKey returns the tab with that key', () => {
        expect(DevConsoleTab.getByKey(DevConsoleTabKey.E2e).label).toBe('E2E');
    });

    it('getByKey falls back to the first tab for an unknown key', () => {
        expect(DevConsoleTab.getByKey('unknown' as DevConsoleTabKey)).toBe(DevConsoleTab.ALL[0]);
    });
});
