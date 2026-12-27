import { FontFamily } from '@/theme/FontFamily';

describe('FontFamily', () => {
    it('uses the bundled Parisienne face for the script wordmark', () => {
        expect(FontFamily.SCRIPT).toBe('Parisienne_400Regular');
    });
});
