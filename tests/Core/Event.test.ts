import { Event } from '@/Core/Event';

describe(Event, () => {
    it('announces to every listener subscribed at the moment', () => {
        const event = new Event<string>();
        const first = jest.fn();
        const second = jest.fn();
        event.subscribe(first);
        event.subscribe(second);

        event.emit('announced');

        expect(first).toHaveBeenCalledWith('announced');
        expect(second).toHaveBeenCalledWith('announced');
    });

    it('the unsubscribe function detaches the listener', () => {
        const event = new Event<string>();
        const listener = jest.fn();
        const unsubscribe = event.subscribe(listener);

        unsubscribe();
        event.emit('announced');

        expect(listener).not.toHaveBeenCalled();
    });

    it('a listener unsubscribed during an emission still receives that one, never the next', () => {
        const event = new Event<string>();
        const unsubscribe: { late: () => void } = { late: () => undefined };
        const first = jest.fn(() => unsubscribe.late());
        const late = jest.fn();
        event.subscribe(first);
        unsubscribe.late = event.subscribe(late);

        event.emit('first');
        event.emit('second');

        expect(first).toHaveBeenCalledTimes(2);
        expect(late).toHaveBeenCalledTimes(1);
        expect(late).toHaveBeenCalledWith('first');
    });

    it('a void event emits without a payload', () => {
        const event = new Event();
        const listener = jest.fn();
        event.subscribe(listener);

        event.emit();

        expect(listener).toHaveBeenCalledTimes(1);
    });
});
