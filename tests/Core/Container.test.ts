import { Container } from '@/Core/Container';
import { DependencyResolutionException } from '@/Exception';

class Dependency {
    public static readonly nbBuilt = { count: 0 };

    public readonly marker: string;

    public constructor(marker: string) {
        Dependency.nbBuilt.count += 1;
        this.marker = marker;
    }
}

class Holder {
    public constructor(private readonly dependency: Dependency) {}

    public getDependencyMarker(): string {
        return this.dependency.marker;
    }
}

describe(Container, () => {
    beforeEach(() => {
        Dependency.nbBuilt.count = 0;
    });

    it('resolves the factory once and caches the instance', () => {
        Container.register(Dependency, () => new Dependency('first'));

        const first = Container.get(Dependency);
        const second = Container.get(Dependency);

        expect(second).toBe(first);
        expect(Dependency.nbBuilt.count).toBe(1);
        expect(first.marker).toBe('first');
    });

    it('builds the singleton at registration time when forceCreation is set', () => {
        Container.register(Dependency, () => new Dependency('forced'), true);

        expect(Dependency.nbBuilt.count).toBe(1);
        expect(Container.get(Dependency)).toBe(Container.get(Dependency));
        expect(Dependency.nbBuilt.count).toBe(1);
    });

    it('leaves the singleton lazy until the first get without forceCreation', () => {
        Container.register(Dependency, () => new Dependency('lazy'));

        expect(Dependency.nbBuilt.count).toBe(0);
        Container.get(Dependency);
        expect(Dependency.nbBuilt.count).toBe(1);
    });

    it('factory builds a fresh instance on every call without caching it', () => {
        Container.register(Dependency, () => new Dependency('built'));
        const build = Container.factory(Dependency);

        const first = build();
        const second = build();

        expect(second).not.toBe(first);
        expect(Dependency.nbBuilt.count).toBe(2);
    });

    it('factory leaves the singleton cache untouched', () => {
        Container.register(Dependency, () => new Dependency('built'));
        const cached = Container.get(Dependency);

        const built = Container.factory(Dependency)();

        expect(built).not.toBe(cached);
        expect(Container.get(Dependency)).toBe(cached);
    });

    it('factory refuses a key with no factory like get does', () => {
        class Unknown {}

        expect(() => Container.factory(Unknown)).toThrow(DependencyResolutionException);
    });

    it('replaces the instance on register and rebuilds from the new factory', () => {
        Container.register(Dependency, () => new Dependency('first'));
        Container.get(Dependency);

        Container.register(Dependency, () => new Dependency('second'));

        const replaced = Container.get(Dependency);

        expect(replaced.marker).toBe('second');
        expect(Dependency.nbBuilt.count).toBe(2);
    });

    it('renew purges the cached instance and resolves the factory in place again', () => {
        Container.register(Dependency, () => new Dependency('stable-factory'));
        const built = Container.get(Dependency);

        const renewed = Container.renew(Dependency);

        expect(renewed).not.toBe(built);
        expect(renewed.marker).toBe('stable-factory');
        expect(Dependency.nbBuilt.count).toBe(2);
    });

    it('renew propagates a swapped dependency to the chain holders', () => {
        Container.register(Dependency, () => new Dependency('before'));
        Container.register(Holder, () => new Holder(Container.get(Dependency)));

        const holderBefore = Container.get(Holder);
        Container.register(Dependency, () => new Dependency('after'));
        Container.renew(Holder);

        const holderAfter = Container.get(Holder);

        expect(holderBefore.getDependencyMarker()).toBe('before');
        expect(holderAfter.getDependencyMarker()).toBe('after');
    });

    it('renew refuses a key with no factory like get does', () => {
        class Unknown {}

        expect(() => Container.renew(Unknown)).toThrow(DependencyResolutionException);
    });
});
