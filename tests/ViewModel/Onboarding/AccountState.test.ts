jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

import type { AppLogger } from '@/Core/AppLogger';
import { Localization } from '@/Localization';
import type { TherapistAccountCreator } from '@/Security/TherapistAccountCreator';
import { AccountState } from '@/ViewModel/Onboarding/AccountState';
import { PasswordStrengthFormatter } from '@/ViewModel/Start/PasswordStrengthFormatter';

const logger = { debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger;

const makeState = (localization: Localization): AccountState =>
    new AccountState(logger, {} as unknown as TherapistAccountCreator, new PasswordStrengthFormatter(localization));

describe('AccountState.getPasswordStrengthView', () => {
    it('returns an empty gauge while no password is typed', () => {
        const view = makeState(new Localization()).getPasswordStrengthView('');

        expect(view.progress).toBe(0);
        expect(view.label).toBe('');
    });

    it('returns the formatter gauge for a typed password', () => {
        const localization = new Localization();
        const expected = new PasswordStrengthFormatter(localization).getView('correct horse battery staple');

        const view = makeState(localization).getPasswordStrengthView('correct horse battery staple');

        expect(view.progress).toBe(expected.progress);
        expect(view.label).toBe(expected.label);
    });
});
