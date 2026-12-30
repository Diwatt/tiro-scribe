import { readFileSync, readdirSync } from 'node:fs';
import { posix } from 'node:path';

/**
 * Layer direction – the domain layers import downward only. A handful of
 * reverse dependencies already exist: they are listed as exceptions and may
 * only shrink. Fixing an exception fails the check until it is removed from
 * the list; a new reverse dependency fails it right away.
 */

const SOURCE_ROOT = 'src';
const IGNORED_DIRECTORIES = new Set(['src/Api/generated', 'src/DevConsole']);
const IMPORT_SPECIFIER = /\b(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g;

/** Domains each source domain may import; same-domain imports are always allowed. */
const ALLOWED_DOMAINS: Readonly<Record<string, readonly string[]>> = {
    Api: ['Core', 'Exception', 'Service'],
    Components: ['Core', 'Entity', 'Localization', 'theme'],
    Core: ['Exception', 'Navigation'],
    Database: ['Core', 'Exception'],
    Entity: ['Database', 'Exception', 'Math', 'Repository'],
    Exception: [],
    InferenceModel: ['Api', 'Core', 'Entity', 'Exception', 'Localization', 'Math', 'Repository', 'Security'],
    Localization: ['Core', 'Exception'],
    Math: ['Core', 'Exception', 'Security'],
    Navigation: ['Exception'],
    Pipeline: ['Api', 'Core', 'Entity', 'Exception', 'InferenceModel', 'Localization', 'Math', 'Repository'],
    Repository: ['Core', 'Database', 'Entity', 'Exception', 'InferenceModel', 'Math', 'Search'],
    Retrieval: ['Core', 'Entity', 'Exception', 'InferenceModel', 'Pipeline', 'Repository', 'Search', 'Service'],
    Scenario: [
        'Components',
        'Core',
        'Database',
        'Entity',
        'Exception',
        'InferenceModel',
        'Localization',
        'Pipeline',
        'Repository',
        'Service',
        'ViewModel',
        'theme',
    ],
    Screen: ['Components', 'Core', 'Entity', 'Localization', 'Navigation', 'Pipeline', 'Service', 'theme', 'ViewModel'],
    Search: [],
    Security: ['Core', 'Database', 'Entity', 'Exception'],
    Service: [
        'Core',
        'Database',
        'Entity',
        'Exception',
        'InferenceModel',
        'Localization',
        'Math',
        'Repository',
        'Security',
    ],
    ViewModel: [
        'Core',
        'Database',
        'Entity',
        'Exception',
        'InferenceModel',
        'Localization',
        'Navigation',
        'Pipeline',
        'Repository',
        'Retrieval',
        'Scenario',
        'Security',
        'Service',
        'theme',
    ],
    theme: ['Components'],
};

/** Current reverse dependencies, as `file -> domain`. Shrink this list, never grow it. */
const LAYER_EXCEPTIONS: readonly string[] = [
    'src/Components/Patient/PatientRow.tsx -> ViewModel',
    'src/Pipeline/Step/ProsodyStep.ts -> Service',
    'src/Pipeline/Step/SpeakerAttributionStep.ts -> Service',
    'src/Service/EncounterRecorder.ts -> Pipeline',
    'src/Service/PseudonymSuggester.ts -> Pipeline',
];

interface FileStat {
    path: string;
    content: string;
}

const isSourceFile = (path: string): boolean => /\.(ts|tsx)$/.test(path);

const collectSourceFiles = (directory: string): string[] => {
    const entries = readdirSync(directory, { withFileTypes: true });
    const paths: string[] = [];
    for (const entry of entries) {
        const path = posix.join(directory, entry.name);
        if (entry.isDirectory()) {
            if (!IGNORED_DIRECTORIES.has(path)) {
                paths.push(...collectSourceFiles(path));
            }
        } else if (isSourceFile(path)) {
            paths.push(path);
        }
    }

    return paths;
};

const domainOf = (path: string): string => path.slice(SOURCE_ROOT.length + 1).split('/')[0] ?? '';

/** The domain a specifier resolves to, alias, relative or relative climb alike. */
const targetDomainOf = (file: string, specifier: string): string | null => {
    if (specifier.startsWith('@/')) {
        return specifier.slice(2).split('/')[0] ?? null;
    }
    if (!specifier.startsWith('.')) {
        return null;
    }
    const resolved = posix.normalize(posix.join(posix.dirname(file), specifier));
    if (!resolved.startsWith(`${SOURCE_ROOT}/`)) {
        return null;
    }

    return domainOf(resolved) || null;
};

const importSpecifiersOf = (content: string): string[] => {
    const specifiers: string[] = [];
    for (const match of content.matchAll(IMPORT_SPECIFIER)) {
        specifiers.push(match[1]);
    }

    return specifiers;
};

const findViolations = (files: readonly FileStat[]): string[] => {
    const violations = new Set<string>();
    for (const file of files) {
        const source = domainOf(file.path);
        const allowed = ALLOWED_DOMAINS[source];
        if (allowed === undefined) {
            continue;
        }
        for (const specifier of importSpecifiersOf(file.content)) {
            const target = targetDomainOf(file.path, specifier);
            if (target === null || target === source || !(target in ALLOWED_DOMAINS)) {
                continue;
            }
            if (!allowed.includes(target)) {
                violations.add(`${file.path} -> ${target}`);
            }
        }
    }

    return [...violations].sort();
};

const readRepoSourceFiles = (): FileStat[] =>
    collectSourceFiles(SOURCE_ROOT).map((path) => ({ path, content: readFileSync(path, 'utf-8') }));

const declaredDomains = (): string[] =>
    readdirSync(SOURCE_ROOT, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .filter((name) => !IGNORED_DIRECTORIES.has(posix.join(SOURCE_ROOT, name)))
        .sort();

const VIOLATION_SAMPLES: readonly FileStat[] = [
    { path: 'src/ViewModel/Climb.ts', content: "import { Button } from '@/Components';\n" },
    { path: 'src/Screen/Climb.ts', content: "import { Repository } from '@/Repository/EncounterRepository';\n" },
    { path: 'src/Components/Climb.tsx', content: "import { Loop } from '@/Pipeline';\n" },
    { path: 'src/Pipeline/Climb.ts', content: "import { VoiceCalibrator } from '@/Service';\n" },
    { path: 'src/Service/Climb.ts', content: "import { QueueState } from '@/ViewModel/Queue/QueueState';\n" },
    { path: 'src/Service/ClimbPipeline.ts', content: "import { StepGraph } from '@/Pipeline';\n" },
];

const CLEAN_SAMPLES: readonly FileStat[] = [
    { path: 'src/ViewModel/Fine.ts', content: "import { EncounterRepository } from '@/Repository/EncounterRepository';\n" },
    { path: 'src/Screen/Fine.tsx', content: "import { QueueState } from '@/ViewModel/Queue/QueueState';\n" },
    { path: 'src/Entity/Encounter.ts', content: "import { EncounterRepository } from '@/Repository/EncounterRepository';\n" },
    { path: 'src/Database/Local.ts', content: "import { Database } from '@/Database/Database';\n" },
    { path: 'src/ViewModel/Text.ts', content: "const label = 'not an import: @/Components';\n" },
];

describe(findViolations, () => {
    it('flags alias and relative imports crossing a forbidden layer boundary', () => {
        expect(findViolations(VIOLATION_SAMPLES)).toEqual([
            'src/Components/Climb.tsx -> Pipeline',
            'src/Pipeline/Climb.ts -> Service',
            'src/Screen/Climb.ts -> Repository',
            'src/Service/Climb.ts -> ViewModel',
            'src/Service/ClimbPipeline.ts -> Pipeline',
            'src/ViewModel/Climb.ts -> Components',
        ]);
    });

    it('keeps allowed downward imports, same-domain imports and plain text clean', () => {
        expect(findViolations(CLEAN_SAMPLES)).toEqual([]);
    });

    it('keeps the source free of new reverse dependencies', () => {
        expect(findViolations(readRepoSourceFiles())).toEqual([...LAYER_EXCEPTIONS].sort());
    });

    it('declares a rule for every source domain', () => {
        expect(Object.keys(ALLOWED_DOMAINS).sort()).toEqual(declaredDomains());
    });
});
