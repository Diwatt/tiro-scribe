import { ModelInstallationFeed } from '@/InferenceModel/Installation/ModelInstallationFeed';

describe('ModelInstallationFeed', () => {
    it('notifies every subscribed listener once per install', () => {
        const feed = new ModelInstallationFeed();
        const first = jest.fn();
        const second = jest.fn();
        feed.onModelInstalled(first);
        feed.onModelInstalled(second);

        feed.notifyModelInstalled();

        expect(first).toHaveBeenCalledTimes(1);
        expect(second).toHaveBeenCalledTimes(1);
    });

    it('stops notifying a listener it was unsubscribed from', () => {
        const feed = new ModelInstallationFeed();
        const listener = jest.fn();
        const unsubscribe = feed.onModelInstalled(listener);

        unsubscribe();
        feed.notifyModelInstalled();

        expect(listener).not.toHaveBeenCalled();
    });

    it('is a no-op with no subscriber', () => {
        const feed = new ModelInstallationFeed();

        expect(() => feed.notifyModelInstalled()).not.toThrow();
    });
});
