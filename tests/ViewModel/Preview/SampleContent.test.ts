import type { AppConfig } from '@/Core/AppConfig';
import { SampleContent } from '@/ViewModel/Preview/SampleContent';

describe('SampleContent', () => {
    it.each([true, false])('follows the development flag (%s)', (isDev) => {
        expect(new SampleContent({ isDev } as AppConfig).isShown()).toBe(isDev);
    });
});
