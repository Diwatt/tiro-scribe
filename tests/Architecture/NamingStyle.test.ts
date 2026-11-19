import { readFileSync, readdirSync } from 'node:fs';
import { posix } from 'node:path';
import * as ts from 'typescript';

/**
 * Naming style guard – class and method naming follows Symfony/PHP conventions,
 * never Rust idioms (`new()`, `into*`, `try*`, `as*`, `unwrap*`). Scanning the
 * repository makes the drift fail the suite instead of relying on code review.
 */

const SOURCE_ROOTS = ['src', 'app'] as const;
const EXCLUDED_PREFIXES = ['src/Api/generated/'] as const;

type SourceFile = { path: string; content: string };
type NamingRule = { id: string; pattern: RegExp; replacement: string };
type Violation = { location: string; message: string };

const BANNED_IDIOMS: readonly NamingRule[] = [
    { id: 'new-factory', pattern: /\.new\(|\bstatic\s+new\b/, replacement: 'static factory Foo.create(...)' },
    { id: 'into-conversion', pattern: /\binto[A-Z]/, replacement: 'destination verb (splitIntoPhrases, getChunks)' },
    { id: 'try-conversion', pattern: /\btry[A-Z]/, replacement: 'domain Exception or is*/has*/can* predicate' },
    { id: 'as-conversion', pattern: /\bas[A-Z][A-Za-z]*\(/, replacement: 'getDurationMs() or destination verb' },
    { id: 'unwrap', pattern: /\bunwrap/, replacement: 'domain Exception, never unwrap' },
];

const isSourceFile = (path: string): boolean => /\.(ts|tsx)$/.test(path);

const isExcluded = (path: string): boolean => EXCLUDED_PREFIXES.some((prefix) => path.startsWith(prefix));

const collectSourceFiles = (directory: string): string[] => {
    const entries = readdirSync(directory, { withFileTypes: true });
    const paths: string[] = [];
    for (const entry of entries) {
        const path = posix.join(directory, entry.name);
        if (entry.isDirectory()) {
            paths.push(...collectSourceFiles(path));
        } else if (isSourceFile(path) && !isExcluded(path)) {
            paths.push(path);
        }
    }

    return paths;
};

const violationsIn = (file: SourceFile): Violation[] => {
    const violations: Violation[] = [];
    const lines = file.content.split('\n');
    lines.forEach((line, index) => {
        for (const rule of BANNED_IDIOMS) {
            if (rule.pattern.test(line)) {
                violations.push({
                    location: `${file.path}:${index + 1}`,
                    message: `[${rule.id}] use ${rule.replacement}`,
                });
            }
        }
    });

    return violations;
};

const namingViolationsOf = (files: readonly SourceFile[]): string[] =>
    files.filter((file) => !isExcluded(file.path)).flatMap(violationsIn).map((violation) => `${violation.location} ${violation.message}`);

const readRepoSourceFiles = (): SourceFile[] => {
    const files: SourceFile[] = [];
    for (const root of SOURCE_ROOTS) {
        for (const path of collectSourceFiles(root)) {
            files.push({ path, content: readFileSync(path, 'utf-8') });
        }
    }

    return files;
};

const VIOLATION_SAMPLES: readonly SourceFile[] = [
    { path: 'src/State/Chunker.ts', content: 'const chunker = Stream.new(rawChunks);\n' },
    { path: 'src/Pipeline/Decoder.ts', content: 'public static new(asrInput: AsrRunInput): Decoder {\n' },
    { path: 'src/Service/Cutter.ts', content: 'const chunks = intoChunks(rawPcm);\n' },
    { path: 'src/Service/Calibration.ts', content: 'const duration = tryParseDuration(rawLine);\n' },
    { path: 'src/Entity/Sample.ts', content: 'const duration = asMs(sampleSpan);\n' },
    { path: 'src/State/Runner.ts', content: 'const fallback = option.unwrapOr(defaultValue);\n' },
];

const CLEAN_SAMPLES: readonly SourceFile[] = [
    { path: 'src/Service/Phrases.ts', content: 'const phrases = splitIntoPhrases(rawPcm);\n' },
    {
        path: 'src/Service/Decoder.ts',
        content: 'try {\n    decode(frame);\n} catch (error) {\n    throw new TranscriptionException(error);\n}\n',
    },
    { path: 'src/State/Recorder.ts', content: 'const startedAt = new Date();\nconst config = settings as RecordingConfig;\n' },
    { path: 'src/State/Calibration.ts', content: 'const duration = span.getDurationMs();\n' },
    { path: 'src/Entity/Vector.ts', content: "const label = 'convert this into PascalCase';\n" },
    { path: 'src/Api/generated/Dto.ts', content: 'const chunks = intoChunks(raw) ?? tryParse(raw);\n' },
];

describe(namingViolationsOf, () => {
    it('flags the Rust idioms with their Symfony replacement', () => {
        expect(namingViolationsOf(VIOLATION_SAMPLES)).toEqual([
            'src/State/Chunker.ts:1 [new-factory] use static factory Foo.create(...)',
            'src/Pipeline/Decoder.ts:1 [new-factory] use static factory Foo.create(...)',
            'src/Service/Cutter.ts:1 [into-conversion] use destination verb (splitIntoPhrases, getChunks)',
            'src/Service/Calibration.ts:1 [try-conversion] use domain Exception or is*/has*/can* predicate',
            'src/Entity/Sample.ts:1 [as-conversion] use getDurationMs() or destination verb',
            'src/State/Runner.ts:1 [unwrap] use domain Exception, never unwrap',
        ]);
    });

    it('keeps keywords, casts, destination verbs and generated code clean', () => {
        expect(namingViolationsOf(CLEAN_SAMPLES)).toEqual([]);
    });

    it('keeps the repository free of Rust-idiom naming', () => {
        expect(namingViolationsOf(readRepoSourceFiles())).toEqual([]);
    });
});

/** Member order - Symfony Coding Standards: within each member group
 * (static properties, instance properties, constructor, static methods,
 * instance methods and accessors) the visibility goes public -> protected ->
 * private, and a static group precedes its instance group (project convention:
 * Properties (static -> instance) -> Constructors -> Methods). Scanned
 * line-wise: the repository is Biome-formatted at four spaces and carries one
 * top-level class per file, so a member declaration is a four-space-indented
 * accessibility modifier and the class block ends at the first zero-column
 * brace. */
type MemberGroup =
    | 'static-property'
    | 'property'
    | 'constructor'
    | 'static-method'
    | 'method';

const MEMBER_LINE = /^    (public|protected|private)(?:[ (]|$)/;
const VISIBILITY_RANK: Record<string, number> = { public: 1, protected: 2, private: 3 };

const groupOf = (line: string): MemberGroup => {
    const isStatic = /private static |public static |protected static /.test(line);
    const declaration = line
        .replace(/^    (public|protected|private)( static)?\s+/, '')
        .replace(/^(abstract|readonly)\s+/, '');
    if (declaration.startsWith('constructor')) {
        return 'constructor';
    }
    if (/^(get|set|async)\s/.test(declaration) || /^[\w$]+(?:<[^>]*>)?\(/.test(declaration)) {
        return isStatic ? 'static-method' : 'method';
    }

    return isStatic ? 'static-property' : 'property';
};

const memberOrderViolationsOf = (files: readonly SourceFile[]): string[] => {
    const violations: string[] = [];
    for (const file of files) {
        if (isExcluded(file.path)) {
            continue;
        }
        let isInClass = false;
        const lastSeenRank: Record<MemberGroup, number> = {
            'static-property': 0,
            property: 0,
            constructor: 0,
            'static-method': 0,
            method: 0,
        };
        const lines = file.content.split('\n');
        for (const [index, line] of lines.entries()) {
            if (!isInClass) {
                isInClass = /^(export )?(abstract )?class /.test(line);
                continue;
            }
            if (/^}/.test(line)) {
                break;
            }
            const match = MEMBER_LINE.exec(line);
            if (match == null) {
                continue;
            }
            const group = groupOf(line);
            const rank = VISIBILITY_RANK[match[1]];
            if (rank < lastSeenRank[group]) {
                violations.push(`${file.path}:${index + 1} a ${match[1]} ${group} follows a more private one`);
            }
            lastSeenRank[group] = Math.max(lastSeenRank[group], rank);
        }
    }

    return violations;
};

describe('member order', () => {
    it('declares the members of every class public -> protected -> private within its category', () => {
        expect(memberOrderViolationsOf(readRepoSourceFiles())).toEqual([]);
    });

    it('flags a private member followed by a public one in the same category', () => {
        const samples: readonly SourceFile[] = [
            {
                path: 'src/State/Sample.ts',
                content: 'export class Sample {\n    private count = 0;\n    public ready = false;\n    public start(): void {}\n}\n',
            },
        ];

        expect(memberOrderViolationsOf(samples)).toEqual(['src/State/Sample.ts:3 a public property follows a more private one']);
    });
});
