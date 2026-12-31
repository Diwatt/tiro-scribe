import { TimecodeFormatter } from '@/ViewModel/Wording/TimecodeFormatter';

describe('TimecodeFormatter', () => {
    it.each([
        [206_000, '03:26'],
        [0, '00:00'],
        [-500, '00:00'],
        [3_725_000, '62:05'],
    ])('reads %d ms as %s', (startMs, expected) => {
        expect(TimecodeFormatter.getTimecode(startMs)).toBe(expected);
    });
});
