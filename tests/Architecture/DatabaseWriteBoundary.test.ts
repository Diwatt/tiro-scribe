import { readFileSync, readdirSync } from 'node:fs';
import { posix } from 'node:path';

/**
 * Database write boundary – every write goes through the write queue's
 * serialized forked units: the raw EntityManager access stays inside the
 * database layer and the repositories, and the transaction segment lives only
 * in the migration runner. A writer outside them bypasses the queue and can
 * lose its rows to a foreign transaction rollback again.
 */

const SOURCE_ROOT = 'src';
const RAW_ENTITY_MANAGER_ACCESS = /\bgetEntityManager\s*\(/;
const RAW_TRANSACTION = /\.transactional\s*\(/;
const ALLOWED_RAW_ACCESS_FILES = new Set(['src/Database/Database.ts', 'src/Database/SchemaMigrator.ts']);
const ALLOWED_RAW_ACCESS_DIRECTORY = 'src/Repository';
const ALLOWED_TRANSACTION_FILES = new Set(['src/Database/SchemaMigrator.ts']);

type FileStat = { path: string; content: string };

const isSourceFile = (path: string): boolean => /\.(ts|tsx)$/.test(path);

const collectSourceFiles = (directory: string): string[] => {
    const entries = readdirSync(directory, { withFileTypes: true });
    const paths: string[] = [];
    for (const entry of entries) {
        const path = posix.join(directory, entry.name);
        if (entry.isDirectory()) {
            paths.push(...collectSourceFiles(path));
        } else if (isSourceFile(path)) {
            paths.push(path);
        }
    }

    return paths;
};

const isAllowedRawAccess = (file: string): boolean =>
    ALLOWED_RAW_ACCESS_FILES.has(file) || file.startsWith(`${ALLOWED_RAW_ACCESS_DIRECTORY}/`);

const findRawEntityManagerAccess = (files: readonly FileStat[]): string[] =>
    files
        .filter((file) => !isAllowedRawAccess(file.path) && RAW_ENTITY_MANAGER_ACCESS.test(file.content))
        .map((file) => file.path);

const findRawTransactions = (files: readonly FileStat[]): string[] =>
    files.filter((file) => !ALLOWED_TRANSACTION_FILES.has(file.path) && RAW_TRANSACTION.test(file.content)).map((file) => file.path);

const readRepoSourceFiles = (): FileStat[] =>
    collectSourceFiles(SOURCE_ROOT).map((path) => ({ path, content: readFileSync(path, 'utf-8') }));

const VIOLATION_SAMPLES: readonly FileStat[] = [
    { path: 'src/State/Climb.ts', content: "import { Database } from '@/Database/Database';\nDatabase.getEntityManager().persist(entity);\n" },
    { path: 'src/Service/Dig.ts', content: "const em = Database.getEntityManager();\nawait em.flush();\n" },
    { path: 'src/DevConsole/Seed/Late.ts', content: "await orm.em.transactional(async (tx) => tx.execute('delete from'));\n" },
];

const CLEAN_SAMPLES: readonly FileStat[] = [
    { path: 'src/Repository/Probes.ts', content: "Container.register(ProbeRepository, () => Database.getEntityManager().getRepository(Probe));\n" },
    { path: 'src/Database/Database.ts', content: "public static getEntityManager() {\n    return Database.getInstance().orm.em;\n}\n" },
    { path: 'src/Database/SchemaMigrator.ts', content: "await this.writeQueue.run((entityManager) => entityManager.transactional(async (tx) => tx.execute('pragma')));\n" },
    { path: 'src/State/Fine.ts', content: "const writer = Container.get(BenchMetricsWriter);\nawait writer.flush();\n" },
    { path: 'src/State/Sibling.ts', content: "import { Database } from '../Database/Database';\nawait Database.getDatabaseKey();\n" },
];

describe(findRawEntityManagerAccess, () => {
    it('flags the entity manager access outside the database layer and the repositories', () => {
        expect(findRawEntityManagerAccess(VIOLATION_SAMPLES)).toEqual(['src/State/Climb.ts', 'src/Service/Dig.ts']);
    });

    it('keeps the database layer, the repositories and the unrelated flushes clean', () => {
        expect(findRawEntityManagerAccess(CLEAN_SAMPLES)).toEqual([]);
    });

    it('keeps the repository free of raw entity manager access outside the write path', () => {
        expect(findRawEntityManagerAccess(readRepoSourceFiles())).toEqual([]);
    });
});

describe(findRawTransactions, () => {
    it('keeps the transaction segment in the migration runner alone', () => {
        expect(findRawTransactions([...VIOLATION_SAMPLES, ...CLEAN_SAMPLES])).toEqual(['src/DevConsole/Seed/Late.ts']);
    });

    it('keeps the repository free of transactions outside the migration runner', () => {
        expect(findRawTransactions(readRepoSourceFiles())).toEqual([]);
    });
});
