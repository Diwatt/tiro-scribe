jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

import { ScenarioMode } from '@/Scenario/ScenarioMode';

describe('ScenarioMode', () => {
    const previous = process.env.EXPO_PUBLIC_SCENARIO_MODE;

    afterEach(() => {
        if (previous === undefined) {
            delete process.env.EXPO_PUBLIC_SCENARIO_MODE;
        } else {
            process.env.EXPO_PUBLIC_SCENARIO_MODE = previous;
        }
    });

    it('stays off when the variable is absent', () => {
        delete process.env.EXPO_PUBLIC_SCENARIO_MODE;

        expect(ScenarioMode.isEnabled()).toBe(false);
    });

    it('stays off for a value other than 1', () => {
        process.env.EXPO_PUBLIC_SCENARIO_MODE = 'true';

        expect(ScenarioMode.isEnabled()).toBe(false);
    });

    it('turns on only for the exact value 1', () => {
        process.env.EXPO_PUBLIC_SCENARIO_MODE = '1';

        expect(ScenarioMode.isEnabled()).toBe(true);
    });
});
