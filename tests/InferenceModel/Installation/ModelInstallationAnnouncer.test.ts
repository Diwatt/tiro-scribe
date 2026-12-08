import { ModelInstallationAnnouncer } from '@/InferenceModel/Installation/ModelInstallationAnnouncer';

describe('ModelInstallationAnnouncer', () => {
    it('notifies every subscribed listener once per install', () => {
        const announcer = new ModelInstallationAnnouncer();
        const first = jest.fn();
        const second = jest.fn();
        announcer.onModelInstalled(first);
        announcer.onModelInstalled(second);

        announcer.notifyModelInstalled();

        expect(first).toHaveBeenCalledTimes(1);
        expect(second).toHaveBeenCalledTimes(1);
    });

    it('stops notifying a listener it was unsubscribed from', () => {
        const announcer = new ModelInstallationAnnouncer();
        const listener = jest.fn();
        const unsubscribe = announcer.onModelInstalled(listener);

        unsubscribe();
        announcer.notifyModelInstalled();

        expect(listener).not.toHaveBeenCalled();
    });

    it('is a no-op with no subscriber', () => {
        const announcer = new ModelInstallationAnnouncer();

        expect(() => announcer.notifyModelInstalled()).not.toThrow();
    });
});
