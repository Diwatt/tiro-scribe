jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));
jest.mock('expo-router', () => ({
    router: {
        back: jest.fn(),
        canGoBack: jest.fn(),
        push: jest.fn(),
        replace: jest.fn(),
    },
}));

import { router } from 'expo-router';
import type { AppLogger } from '@/Core/AppLogger';
import { AppRouter } from '@/Core/AppRouter';
import { RouteParameterMissingException } from '@/Exception';
import { RoutePath } from '@/Navigation';

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

const makeRouter = (): AppRouter => new AppRouter(makeLogger());

const OPEN_CASES: readonly { name: string; route: Parameters<AppRouter['open']>[0]; params?: Parameters<AppRouter['open']>[1]; expected: string }[] = [
    { name: 'a fixed route', route: RoutePath.QUEUE, expected: '/main/queue' },
    {
        name: 'a path parameter',
        route: RoutePath.ENCOUNTER,
        params: { encounterUuid: 'enc-1' },
        expected: '/main/encounter/enc-1',
    },
    {
        name: 'path and query parameters',
        route: RoutePath.ENCOUNTER,
        params: { encounterUuid: 'enc-1', focusStartMs: 1_200 },
        expected: '/main/encounter/enc-1?focusStartMs=1200',
    },
];

const REPLACE_CASES: readonly { name: string; route: Parameters<AppRouter['replace']>[0]; params?: Parameters<AppRouter['replace']>[1]; expected: string }[] = [
    { name: 'a fixed route', route: RoutePath.HOME, expected: '/main' },
    {
        name: 'a boolean query parameter',
        route: RoutePath.RECORDING,
        params: { autoStart: true },
        expected: '/main/recording?autoStart=true',
    },
    {
        name: 'an encoded query parameter',
        route: RoutePath.RECORDING,
        params: { autoStart: true, patientId: 'patient/1' },
        expected: '/main/recording?autoStart=true&patientId=patient%2F1',
    },
    {
        name: 'several encoded query parameters',
        route: RoutePath.ENCOUNTER_SAVED,
        params: { duration: '1:02', range: '10:00 -> 10:02' },
        expected: '/main/encounter-saved?duration=1%3A02&range=10%3A00%20-%3E%2010%3A02',
    },
];

describe('AppRouter', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        jest.mocked(router.canGoBack).mockReturnValue(true);
    });

    describe('back', () => {
        it('goes back when the history stack has a screen', () => {
            makeRouter().back();

            expect(router.back).toHaveBeenCalledTimes(1);
        });

        it('logs when there is no history to go back to', () => {
            jest.mocked(router.canGoBack).mockReturnValue(false);
            const logger = makeLogger();

            new AppRouter(logger).back();

            expect(router.back).not.toHaveBeenCalled();
            expect(logger.warn).toHaveBeenCalledWith('[AppRouter] Cannot go back, history stack is empty.');
        });

        it('logs instead of throwing when going back fails', () => {
            jest.mocked(router.canGoBack).mockImplementation((): boolean => {
                throw new Error('navigation unavailable');
            });
            const logger = makeLogger();

            new AppRouter(logger).back();

            expect(logger.error).toHaveBeenCalledWith('[AppRouter] Failed to go back', expect.any(Error));
        });
    });

    describe('backOrHome', () => {
        it('pops the screen when there is history to pop', () => {
            makeRouter().backOrHome();

            expect(router.back).toHaveBeenCalledTimes(1);
            expect(router.replace).not.toHaveBeenCalled();
        });

        it('replaces with home when there is no history', () => {
            jest.mocked(router.canGoBack).mockReturnValue(false);

            makeRouter().backOrHome();

            expect(router.back).not.toHaveBeenCalled();
            expect(router.replace).toHaveBeenCalledWith('/main');
        });

        it('logs instead of throwing when leaving the screen fails', () => {
            jest.mocked(router.canGoBack).mockImplementation((): boolean => {
                throw new Error('navigation unavailable');
            });
            const logger = makeLogger();

            new AppRouter(logger).backOrHome();

            expect(logger.error).toHaveBeenCalledWith('[AppRouter] Failed to leave the screen', expect.any(Error));
        });
    });

    describe('open', () => {
        it.each(OPEN_CASES)('pushes $name', ({ route, params, expected }) => {
            makeRouter().open(route, params);

            expect(router.push).toHaveBeenCalledWith(expected);
        });

        it('throws instead of pushing when a path parameter is missing', () => {
            expect(() => makeRouter().open(RoutePath.ENCOUNTER)).toThrow(RouteParameterMissingException);
            expect(router.push).not.toHaveBeenCalled();
        });

        it('logs instead of throwing when a push fails', () => {
            jest.mocked(router.push).mockImplementation((): void => {
                throw new Error('navigation unavailable');
            });
            const logger = makeLogger();

            new AppRouter(logger).open(RoutePath.QUEUE);

            expect(logger.error).toHaveBeenCalledWith(
                '[AppRouter] Failed to push path: /main/queue',
                expect.any(Error),
            );
        });
    });

    describe('replace', () => {
        it.each(REPLACE_CASES)('replaces with $name', ({ route, params, expected }) => {
            makeRouter().replace(route, params);

            expect(router.replace).toHaveBeenCalledWith(expected);
        });

        it('logs instead of throwing when a replace fails', () => {
            jest.mocked(router.replace).mockImplementation((): void => {
                throw new Error('navigation unavailable');
            });
            const logger = makeLogger();

            new AppRouter(logger).replace(RoutePath.HOME);

            expect(logger.error).toHaveBeenCalledWith(
                '[AppRouter] Failed to replace path: /main',
                expect.any(Error),
            );
        });
    });
});
