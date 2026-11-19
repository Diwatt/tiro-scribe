import { DeviceMemoryStatus } from '../src/DeviceMemoryStatus';

describe('DeviceMemoryStatus', () => {
    it('keeps the three memory fields', () => {
        const status = DeviceMemoryStatus.create(2_500_000_000, 8_000_000_000, false);

        expect(status.availableBytes).toBe(2_500_000_000);
        expect(status.totalBytes).toBe(8_000_000_000);
        expect(status.isLowRamDevice).toBe(false);
    });

    it('hasAvailableMemoryFor is true when the available bytes cover the request', () => {
        const status = DeviceMemoryStatus.create(2_500_000_000, 8_000_000_000, false);

        expect(status.hasAvailableMemoryFor(2_500_000_000)).toBe(true);
        expect(status.hasAvailableMemoryFor(1_000_000_000)).toBe(true);
    });

    it('hasAvailableMemoryFor is false below the request', () => {
        const status = DeviceMemoryStatus.create(2_500_000_000, 8_000_000_000, false);

        expect(status.hasAvailableMemoryFor(2_500_000_001)).toBe(false);
    });
});
