import { StorageFootprint } from '@/Service/Value/StorageFootprint';

describe('StorageFootprint', () => {
    it('sums audio, database and models', () => {
        expect(new StorageFootprint(10, 20, 30).getTotalBytes()).toBe(60);
    });
});
