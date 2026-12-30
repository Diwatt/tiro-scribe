/** EventLoop - yields to the UI / JS event loop so pending updates render before heavier work. */
export class EventLoop {
    /** Yields to the next idle cycle, frame, or tick, in that preference order. */
    public static yield(): Promise<void> {
        if (typeof requestIdleCallback === 'function') {
            return new Promise<void>((resolve) => requestIdleCallback(() => resolve()));
        }

        if (typeof requestAnimationFrame === 'function') {
            return new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        }

        return new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
}
