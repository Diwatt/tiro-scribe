import { RouteParameterMissingException } from '@/Exception';
import { Route, RouteName } from '@/Navigation';

describe('Route', () => {
    it('returns the pattern unchanged without parameters', () => {
        const route = new Route(RouteName.Queue, '/main/queue');

        expect(route.getPath()).toBe('/main/queue');
    });

    it('fills a path parameter and encodes it', () => {
        const route = new Route(RouteName.Encounter, '/main/encounter/:encounterUuid');

        expect(route.getPath({ encounterUuid: 'enc/1' })).toBe('/main/encounter/enc%2F1');
    });

    it('appends the extra parameters as an encoded query string in order', () => {
        const route = new Route(RouteName.Encounter, '/main/encounter/:encounterUuid');

        expect(route.getPath({ encounterUuid: 'enc-1', focusStartMs: 134_000, mode: 'a b' })).toBe(
            '/main/encounter/enc-1?focusStartMs=134000&mode=a%20b',
        );
    });

    it('serializes boolean query parameters', () => {
        const route = new Route(RouteName.Recording, '/main/recording');

        expect(route.getPath({ autoStart: true })).toBe('/main/recording?autoStart=true');
    });

    it('omits null and undefined query parameters', () => {
        const route = new Route(RouteName.Recording, '/main/recording');

        expect(route.getPath({ autoStart: true, patientId: null, mode: undefined })).toBe(
            '/main/recording?autoStart=true',
        );
    });

    it('throws when a path parameter is missing', () => {
        const route = new Route(RouteName.Encounter, '/main/encounter/:encounterUuid');

        expect(() => route.getPath()).toThrow(RouteParameterMissingException);
    });

    it('throws when a path parameter is null', () => {
        const route = new Route(RouteName.Encounter, '/main/encounter/:encounterUuid');

        expect(() => route.getPath({ encounterUuid: null })).toThrow(RouteParameterMissingException);
    });
});
