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
