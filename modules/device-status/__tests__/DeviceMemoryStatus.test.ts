import { DeviceMemoryStatus } from '../src/DeviceMemoryStatus';

describe(DeviceMemoryStatus, () => {
    it('keeps the four memory fields', () => {
        const status = DeviceMemoryStatus.create(2_500_000_000, 8_000_000_000, false, false);

        expect(status.availableBytes).toBe(2_500_000_000);
        expect(status.totalBytes).toBe(8_000_000_000);
        expect(status.isLowRamDevice).toBe(false);
        expect(status.isUnderMemoryPressure).toBe(false);
    });

    it('carries a raised pressure flag through', () => {
        const status = DeviceMemoryStatus.create(600_000_000, 8_000_000_000, false, true);

        expect(status.isUnderMemoryPressure).toBe(true);
    });
});
