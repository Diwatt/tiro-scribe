import { NativeNotificationPermissionRequester } from '@/Service/NativeNotificationPermissionRequester';
import { NotificationPermissionAnswer } from '@/Service/Value/NotificationPermissionAnswer';
import { NotificationPermissionState } from '@/ViewModel/Onboarding/NotificationPermissionState';

describe('NotificationPermissionState', () => {
    const makeLogger = () => ({ debug: jest.fn(), error: jest.fn() }) as never;

    const makePermission = (isEligible: boolean) => {
        const request = jest.fn(async () => NotificationPermissionAnswer.Refused);
        const permission = { isEligible, request } as unknown as NativeNotificationPermissionRequester;

        return { permission, request };
    };

    it('reports the platform eligibility', () => {
        expect(new NotificationPermissionState(makeLogger(), makePermission(true).permission).isEligible).toBe(true);
        expect(new NotificationPermissionState(makeLogger(), makePermission(false).permission).isEligible).toBe(false);
    });

    it('answers with the granted system dialog', async () => {
        const { permission, request } = makePermission(true);
        request.mockResolvedValue(NotificationPermissionAnswer.Granted);
        const state = new NotificationPermissionState(makeLogger(), permission);

        await state.request();

        expect(request).toHaveBeenCalledTimes(1);
        expect(state.hasAnswered$.get()).toBe(true);
        expect(state.isGranted$.get()).toBe(true);
    });

    it('answers with the refused system dialog', async () => {
        const { permission, request } = makePermission(true);
        request.mockResolvedValue(NotificationPermissionAnswer.Refused);
        const state = new NotificationPermissionState(makeLogger(), permission);

        await state.request();

        expect(state.hasAnswered$.get()).toBe(true);
        expect(state.isGranted$.get()).toBe(false);
    });

    it('declines without opening the dialog', () => {
        const { permission, request } = makePermission(true);
        const state = new NotificationPermissionState(makeLogger(), permission);

        state.decline();

        expect(request).not.toHaveBeenCalled();
        expect(state.hasAnswered$.get()).toBe(true);
        expect(state.isGranted$.get()).toBe(false);
    });

    it('answers once: a second request keeps the first answer', async () => {
        const { permission, request } = makePermission(true);
        request.mockResolvedValue(NotificationPermissionAnswer.Granted);
        const state = new NotificationPermissionState(makeLogger(), permission);

        await state.request();
        request.mockClear();
        await state.request();

        expect(request).not.toHaveBeenCalled();
        expect(state.isGranted$.get()).toBe(true);
    });

    it('decline keeps an already given answer', async () => {
        const { permission, request } = makePermission(true);
        request.mockResolvedValue(NotificationPermissionAnswer.Granted);
        const state = new NotificationPermissionState(makeLogger(), permission);

        await state.request();
        state.decline();

        expect(state.isGranted$.get()).toBe(true);
        expect(state.hasAnswered$.get()).toBe(true);
    });

    it('reset reopens the unanswered card', async () => {
        const { permission, request } = makePermission(true);
        request.mockResolvedValue(NotificationPermissionAnswer.Refused);
        const state = new NotificationPermissionState(makeLogger(), permission);

        await state.request();
        state.reset();

        expect(state.hasAnswered$.get()).toBe(false);
        expect(state.isGranted$.get()).toBe(false);
    });
});
