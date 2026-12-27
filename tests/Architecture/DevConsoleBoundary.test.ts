import { readFileSync, readdirSync } from 'node:fs';
import { join, posix } from 'node:path';

/**
 * DevConsole boundary – the dev bench code lives only inside src/DevConsole and
 * nothing outside may import it (the bench measures production, production
 * never depends on the bench). The one legal entry point is the expo-router
 * route app/(dev)/dev-console.tsx, which mounts the DevConsole screen.
 */

const SOURCE_ROOTS = ['src', 'app'] as const;
const BANNED_ROOT = 'src/DevConsole';
/** The expo-router routes are the only allowed entry points into the bench
 * code: the dev console screen and the dev overlay gate. */
const ALLOWED_FILES = new Set(['app/(dev)/dev-console.tsx', 'app/(dev)/dev-overlay.tsx']);
const IMPORT_SPECIFIER = /\b(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g;

type FileStat = { path: string; content: string };

const isSourceFile = (path: string): boolean => /\.(ts|tsx)$/.test(path);

const isInsideBannedRoot = (file: string): boolean => file.startsWith(`${BANNED_ROOT}/`);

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

/** Every import specifier of a file, alias, relative and dynamic alike. */
const importSpecifiersOf = (content: string): string[] => {
    const specifiers: string[] = [];
    for (const match of content.matchAll(IMPORT_SPECIFIER)) {
        specifiers.push(match[1]);
    }

    return specifiers;
};

/** True when the specifier resolves under src/DevConsole: either the '@/'
 * alias (mapped to src/ in tsconfig) or a relative path that climbs out. */
const resolvesIntoDevConsole = (file: string, specifier: string): boolean => {
    if (specifier.startsWith('@/DevConsole')) {
        return true;
    }
    if (!specifier.startsWith('.')) {
        return false;
    }
    const resolved = posix.normalize(posix.join(posix.dirname(file), specifier));

    return resolved === BANNED_ROOT || resolved.startsWith(`${BANNED_ROOT}/`);
};

const findDevConsoleImports = (files: readonly FileStat[]): string[] => {
    const violations: string[] = [];
    for (const file of files) {
        if (isInsideBannedRoot(file.path) || ALLOWED_FILES.has(file.path)) {
            continue;
        }
        if (importSpecifiersOf(file.content).some((specifier) => resolvesIntoDevConsole(file.path, specifier))) {
            violations.push(file.path);
        }
    }

    return violations;
};

const readRepoSourceFiles = (): FileStat[] => {
    const files: FileStat[] = [];
    for (const root of SOURCE_ROOTS) {
        for (const path of collectSourceFiles(root)) {
            files.push({ path, content: readFileSync(path, 'utf-8') });
        }
    }

    return files;
};

const VIOLATION_SAMPLES: readonly FileStat[] = [
    { path: 'src/Screen/index.ts', content: "export { DevConsoleScreen } from '@/DevConsole';\n" },
    { path: 'src/State/Some.ts', content: "import { Bench } from '@/DevConsole/State/WhisperFreeDecodeState';\n" },
    { path: 'src/State/Climb.ts', content: "import { Bench } from '../DevConsole/Value/WhisperFreeDecodeResult';\n" },
    { path: 'src/State/Dynamic.ts', content: "const m = import('@/DevConsole/Benchmark/WhisperTeacherForcedDecoder');\n" },
];

const CLEAN_SAMPLES: readonly FileStat[] = [
    { path: 'src/DevConsole/State/Bench.ts', content: "import { WhisperModel } from '@/InferenceModel/Asr';\n" },
    { path: 'src/State/Fine.ts', content: "import { Database } from '@/Database/Database';\n" },
    { path: 'src/State/Sibling.ts', content: "import { Entity } from '../Entity/Entity';\n" },
    { path: 'app/(dev)/dev-console.tsx', content: "import { DevConsoleScreen } from '@/DevConsole';\n" },
    { path: 'src/State/DevString.ts', content: "const label = 'not an import: @/DevConsole';\n" },
];

describe(findDevConsoleImports, () => {
    it('flags alias, relative and dynamic imports reaching into src/DevConsole', () => {
        expect(findDevConsoleImports(VIOLATION_SAMPLES)).toEqual([
            'src/Screen/index.ts',
            'src/State/Some.ts',
            'src/State/Climb.ts',
            'src/State/Dynamic.ts',
        ]);
    });

    it('keeps the bench itself, plain imports and the router route clean', () => {
        expect(findDevConsoleImports(CLEAN_SAMPLES)).toEqual([]);
    });

    it('keeps the repository free of DevConsole imports outside src/DevConsole', () => {
        expect(findDevConsoleImports(readRepoSourceFiles())).toEqual([]);
    });
});
