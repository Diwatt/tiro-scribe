import type { Options } from '@mikro-orm/core';
import type { SqlEntityManager } from '@mikro-orm/sql';
import { MikroORM, SqliteDriver } from '@mikro-orm/sql';
import { deleteDatabaseAsync } from 'expo-sqlite';
import type { Dialect } from 'kysely';
import { ExpoDialect } from 'kysely-expo';
import { AppConfig } from '@/Core/AppConfig';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { Event } from '@/Core/Event';
import { DatabaseException } from '@/Exception';
import { DatabaseWriteQueue } from './DatabaseWriteQueue';
import { SchemaMigrationChain } from './SchemaMigrationChain';
import { SchemaMigrator } from './SchemaMigrator';
import { SqlCipherConnection } from './SqlCipherConnection';
import { ErrorMessage } from '@/Exception';

/**
 * Database: MikroORM singleton over the expo-sqlite connection (kysely-expo dialect).
 * initialize() opens the ORM, syncs the schema (additive) and caches the instance.
 */
export class Database {
    private static readonly errorCodeNotInitialized = 'DATABASE_NOT_INITIALIZED';
    private static readonly errorCodeKeyUnavailable = 'DATABASE_KEY_UNAVAILABLE';
    private static readonly closeEvent = new Event<void>();

    private static instance: Database | null = null;
    private static databaseKey: string | null = null;
    /** The in-flight boot, shared by every concurrent caller: two unlocks or a
     * foreground resume racing the first one must never open a second ORM on
     * the same database (two migrations on one connection interleave their
     * transactions, and the loser leaks its connection). */
    private static initialization: Promise<Database> | null = null;
    /** The root em, set before the migrations run: the write queue forks it
     * while the singleton itself is still being built. */
    private static rootEm: SqlEntityManager | null = null;

    private constructor(private readonly orm: InstanceType<typeof MikroORM>) {}

    /**
     * Idempotent. The caller supplies the entity list (production: ENTITY_CLASSES from
     * @/Entity) and the RAM-held dbKey (decrypted from the keyfile or created at
     * onboarding). A custom dialect (test injection, e.g. SqlJsDialect) bypasses the
     * SQLCipher open path — production always goes through SqlCipherConnection.
     */
    public static async initialize(options: {
        dialect?: Dialect;
        entities: Options['entities'];
        dbKey: string;
    }): Promise<Database> {
        if (Database.instance != null) {
            return Database.instance;
        }
        Database.initialization ??= Database.open(options).catch((error: unknown) => {
            // a failed boot never poisons the next attempt
            Database.initialization = null;
            throw error;
        });

        return Database.initialization;
    }

    /** Announces every close/reset: in-memory caches over the vault drop their entries. */
    public static onClosed(listener: () => void): () => void {
        return Database.closeEvent.subscribe(listener);
    }

    /** The RAM-held SQLCipher key: needed once more at onboarding finalize to write the keyfile. */
    public static getDatabaseKey(): string {
        if (Database.databaseKey == null) {
            throw new DatabaseException(
                'Database key unavailable. The database is not initialized.',
                Database.errorCodeKeyUnavailable,
            );
        }

        return Database.databaseKey;
    }

    public static getInstance(): Database {
        if (Database.instance == null) {
            throw new DatabaseException(
                'Database not initialized. Call Database.initialize() before using repositories.',
                Database.errorCodeNotInitialized,
            );
        }

        return Database.instance;
    }

    /** EntityManager: `getRepository(Therapist)` infers TherapistRepository automatically. */
    public static getEntityManager() {
        return Database.getInstance().orm.em;
    }

    /** A fresh write context for the write queue: its own identity map and
     * unit of work, released with the write unit that holds it. */
    public static forkForWrite(): SqlEntityManager {
        if (Database.rootEm == null) {
            throw new DatabaseException(
                'Database not initialized. Call Database.initialize() before using repositories.',
                Database.errorCodeNotInitialized,
            );
        }

        return Database.rootEm.fork();
    }

    /** Dev helper: deletes the SQLite file (and WAL/SHM sidecars) and clears the singleton. */
    public static async reset(): Promise<void> {
        const appConfig = Container.get(AppConfig);
        try {
            // Refused natively while a cached connection for this path still exists;
            // the file erasure below stays authoritative and the next open always
            // creates a fresh connection (see SqlCipherConnection).
            await deleteDatabaseAsync(appConfig.databaseName);
        } catch (error: unknown) {
            Container.get(AppLogger).warn('[Database] native delete refused, erasing the files directly', {
                error: ErrorMessage.describe(error),
            });
        }
        await SqlCipherConnection.deleteDatabaseFiles(appConfig.databaseName);
        Database.instance = null;
        Database.initialization = null;
        Database.databaseKey = null;
        Database.rootEm = null;
        Database.closeEvent.emit();
    }

    public static async close(): Promise<void> {
        if (Database.instance != null) {
            await Database.instance.orm.close(true);
            Database.instance = null;
        }
        Database.initialization = null;
        Database.databaseKey = null;
        Database.rootEm = null;
        Database.closeEvent.emit();
    }

    /** Opens the ORM, runs the versioned migrations then the additive sync —
     * once per process, behind the single-flight initialize(). */
    private static async open(options: {
        dialect?: Dialect;
        entities: Options['entities'];
        dbKey: string;
    }): Promise<Database> {
        const appConfig = Container.get(AppConfig);
        const dialect =
            options.dialect ??
            new ExpoDialect({ database: await SqlCipherConnection.open(appConfig.databaseName, options.dbKey) });

        const orm = await MikroORM.init({
            driver: SqliteDriver,
            entities: options.entities,
            dbName: appConfig.databaseName,
            driverOptions: dialect,
            // app-wide singleton EM (no request scoping in a local-first mobile app)
            allowGlobalContext: true,
        });
        Database.rootEm = orm.em;
        // The versioned migrations (purges, backfills) run before the additive
        // sync: an update that would collide with the stored rows must never see them.
        await new SchemaMigrator(
            Container.get(DatabaseWriteQueue),
            SchemaMigrationChain.boot,
            Container.get(AppLogger),
        ).run();
        // safe: true keeps the schema sync additive — without it MikroORM drops tables
        // it does not know (probe_survival, future raw tables) on every boot.
        await orm.schema.update({ safe: true });

        Database.instance = new Database(orm);
        Database.databaseKey = options.dbKey;

        return Database.instance;
    }
}
