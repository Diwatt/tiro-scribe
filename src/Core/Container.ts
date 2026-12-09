import { DependencyResolutionException } from '@/Exception';

export type ClassType<TInstance = unknown> = abstract new (...args: never[]) => TInstance;

export class Container {
    private static readonly dependencies = new Map<ClassType | symbol, unknown>();
    private static readonly factories = new Map<ClassType | symbol, () => unknown>();

    /** The builder of one registration: a fresh instance on every call, for the
     * working objects an actor creates once per pass. The singleton cache is
     * never touched. */
    public static factory<T>(key: ClassType<T> | symbol): () => T {
        const build = Container.getFactory<T>(key);

        return () => build();
    }

    public static get<T>(key: ClassType<T> | symbol): T {
        if (Container.dependencies.has(key)) {
            return Container.dependencies.get(key) as T;
        }

        const instance = Container.getFactory<T>(key)();
        Container.dependencies.set(key, instance);

        return instance;
    }

    public static register<T>(key: ClassType<T> | symbol, factory: () => T, forceCreation = false): void {
        Container.factories.set(key, factory);
        Container.dependencies.delete(key);

        if (forceCreation) {
            Container.dependencies.set(key, factory());
        }
    }

    /** Purges the cached instance and resolves the registered factory again:
     * the wiring stays, only the singleton is rebuilt (a swapped dependency
     * propagates to the chain holders). */
    public static renew<T>(key: ClassType<T> | symbol): T {
        Container.dependencies.delete(key);

        return Container.get(key);
    }

    private static getFactory<T>(key: ClassType<T> | symbol): () => T {
        const factory = Container.factories.get(key);
        if (!factory) {
            throw new DependencyResolutionException(`No factory registered for ${Container.registrationKeyToString(key)}`);
        }
        return factory as () => T;
    }

    private static registrationKeyToString(key: ClassType | symbol): string {
        return typeof key === 'symbol' ? key.toString() : (key.name || key.toString());
    }
}
