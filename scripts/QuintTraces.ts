import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { z } from 'zod';

const QUINT_VERSION = '0.35.1';
const TRACE_MODULE = 'tests/Model/AudioLifecycleTraces.qnt';
const OUTPUT_DIRECTORY = 'tests/Pipeline/Orchestration/__fixtures__/quint-traces';
const NO_STEP = 'none';
const ITF_FILE_PATTERN = /^trace_(.+)_\d+\.itf\.json$/;

const ITF_STATE_SCHEMA = z.object({
    lastEvent: z.string(),
    lastStep: z.string(),
    cursor: z.object({
        '#map': z.array(z.tuple([z.string(), z.object({ '#bigint': z.string() })])),
    }),
    hasOutput: z.object({
        '#map': z.array(z.tuple([z.string(), z.boolean()])),
    }),
    isCompleted: z.object({
        '#map': z.array(z.tuple([z.string(), z.boolean()])),
    }),
    isAudioOnDisk: z.boolean(),
});
const ITF_TRACE_SCHEMA = z.object({
    states: z.array(ITF_STATE_SCHEMA),
});

type ItfState = z.infer<typeof ITF_STATE_SCHEMA>;

/**
 * QuintTraces - regenerates the ITF trace fixtures replayed by
 * AudioLifecycle.property.test.ts: runs the deterministic scenarios of
 * AudioLifecycleTraces.qnt through `quint test` and keeps only the observable
 * state after each event.
 */
class QuintTraces {
    public run(): void {
        const outputDirectory = path.resolve(OUTPUT_DIRECTORY);
        fs.mkdirSync(outputDirectory, { recursive: true });
        const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'quint-traces-'));
        try {
            execFileSync(
                'pnpm',
                [
                    'dlx',
                    `@informalsystems/quint@${QUINT_VERSION}`,
                    'test',
                    TRACE_MODULE,
                    '--out-itf',
                    path.join(temporaryDirectory, 'trace_{test}_{seq}.itf.json'),
                ],
                { stdio: 'inherit' },
            );
            const generatedFileNames = this.writeFixtures(temporaryDirectory, outputDirectory);
            this.removeStaleFixtures(outputDirectory, generatedFileNames);
        } finally {
            fs.rmSync(temporaryDirectory, { recursive: true, force: true });
        }
    }

    private writeFixtures(temporaryDirectory: string, outputDirectory: string): Set<string> {
        const generatedFileNames = new Set<string>();
        for (const itfFileName of fs.readdirSync(temporaryDirectory).sort()) {
            const testName = ITF_FILE_PATTERN.exec(itfFileName)?.[1];
            if (testName === undefined) {
                continue;
            }
            const fixture = this.buildFixture(testName, path.join(temporaryDirectory, itfFileName));
            const fixtureFileName = `${QuintTraces.toKebabCase(testName)}.trace.json`;
            const fixturePath = path.join(outputDirectory, fixtureFileName);
            fs.writeFileSync(fixturePath, `${JSON.stringify(fixture, null, 2)}\n`);
            generatedFileNames.add(fixtureFileName);
            console.log(`[quint-traces] ${fixturePath}`);
        }

        return generatedFileNames;
    }

    private removeStaleFixtures(outputDirectory: string, generatedFileNames: ReadonlySet<string>): void {
        for (const fileName of fs.readdirSync(outputDirectory)) {
            if (fileName.endsWith('.trace.json') && !generatedFileNames.has(fileName)) {
                fs.rmSync(path.join(outputDirectory, fileName));
            }
        }
    }

    private buildFixture(testName: string, itfPath: string): object {
        const rawTrace: unknown = JSON.parse(fs.readFileSync(itfPath, 'utf-8'));
        const trace = ITF_TRACE_SCHEMA.parse(rawTrace);
        const events = trace.states.slice(1).map((state) => ({
            kind: state.lastEvent,
            step: state.lastStep === NO_STEP ? null : state.lastStep,
            expect: {
                cursor: QuintTraces.decodeNumberMap(state.cursor),
                hasOutput: QuintTraces.decodeBooleanMap(state.hasOutput),
                isCompleted: QuintTraces.decodeBooleanMap(state.isCompleted),
                isAudioOnDisk: state.isAudioOnDisk,
            },
        }));

        return {
            format: 'quint-trace-v1',
            scenario: QuintTraces.toKebabCase(testName),
            source: TRACE_MODULE,
            events,
        };
    }

    private static decodeNumberMap(raw: ItfState['cursor']): Record<string, number> {
        return Object.fromEntries(raw['#map'].map(([step, value]) => [step, Number(value['#bigint'])]));
    }

    private static decodeBooleanMap(raw: ItfState['hasOutput']): Record<string, boolean> {
        return Object.fromEntries(raw['#map']);
    }

    private static toKebabCase(testName: string): string {
        const baseName = testName.replace(/Test$/, '');

        return baseName.replace(/[A-Z]/g, (letter, offset) =>
            offset === 0 ? letter.toLowerCase() : `-${letter.toLowerCase()}`,
        );
    }
}

if (process.argv[1] === import.meta.filename) {
    try {
        new QuintTraces().run();
    } catch (error: unknown) {
        console.error(error instanceof Error ? error.message : String(error));
        process.exitCode = 1;
    }
}
