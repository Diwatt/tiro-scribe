import { readFileSync } from 'node:fs';
import { PipelineException } from '@/Exception';
import { LifecycleActionKind } from '../Pipeline/Orchestration/LifecycleAction';
import { LifecycleStepDefinition } from '../Pipeline/Orchestration/LifecycleStepDefinition';

const MODEL_PATH = 'tests/Model/AudioLifecycle.qnt';

const readModel = (): string => readFileSync(MODEL_PATH, 'utf-8');

const splitTokens = (text: string): string[] =>
    text
        .split(',')
        .map((token) => token.trim())
        .filter((token) => token.length > 0);

const parseStringConstants = (source: string): Map<string, string> => {
    const constants = new Map<string, string>();
    for (const match of source.matchAll(/pure val (\w+) = "([^"]+)"/g)) {
        constants.set(match[1], match[2]);
    }

    return constants;
};

const parseSetTokens = (source: string, name: string): string[] => {
    const match = source.match(new RegExp(`pure val ${name} = Set\\(([^)]*)\\)`));
    if (match === null) {
        throw new PipelineException(`the Quint model declares no ${name} set`);
    }

    return splitTokens(match[1]);
};

const parseMapEntries = (source: string, name: string): Map<string, string> => {
    const match = source.match(new RegExp(`pure val ${name} = Map\\(([^)]*)\\)`));
    if (match === null) {
        throw new PipelineException(`the Quint model declares no ${name} map`);
    }
    const entries = new Map<string, string>();
    for (const entry of splitTokens(match[1])) {
        const [key, value] = entry.split('->').map((part) => part.trim());
        if (key === undefined || value === undefined) {
            throw new PipelineException(`malformed ${name} entry: ${entry}`);
        }
        entries.set(key, value);
    }

    return entries;
};

const parseDependsOn = (source: string, constants: ReadonlyMap<string, string>): Map<string, string[]> => {
    const start = source.indexOf('pure def dependsOn');
    const nextDefinition = source.indexOf('pure def ', start + 1);
    const body = source.slice(start, nextDefinition);
    const branches = new Map<string, string[]>();
    for (const match of body.matchAll(/if \(stepKey == (\w+)\) Set\(([^)]*)\)/g)) {
        branches.set(match[1], splitTokens(match[2]));
    }
    const defaultMatch = body.match(/else Set\(([^)]*)\)/);
    if (defaultMatch === null) {
        throw new PipelineException('the Quint dependsOn definition has no default branch');
    }
    for (const token of parseSetTokens(source, 'STEPS')) {
        if (!branches.has(token)) {
            branches.set(token, splitTokens(defaultMatch[1]));
        }
    }
    const byModelName = new Map<string, string[]>();
    for (const [token, dependencies] of branches) {
        byModelName.set(
            constants.get(token) ?? token,
            dependencies.map((dependency) => constants.get(dependency) ?? dependency),
        );
    }

    return byModelName;
};

const expectedByModelName = <T>(pick: (definition: LifecycleStepDefinition) => T): Record<string, T> =>
    Object.fromEntries(LifecycleStepDefinition.ALL.map((definition) => [definition.modelName, pick(definition)]));

describe('AudioLifecycle Quint parity', () => {
    const source = readModel();
    const constants = parseStringConstants(source);

    it('declares the same step names as LifecycleStepDefinition.ALL', () => {
        const modelSteps = parseSetTokens(source, 'STEPS').map((token) => constants.get(token) ?? token).sort();

        expect(modelSteps).toEqual(LifecycleStepDefinition.ALL.map((definition) => definition.modelName).sort());
    });

    it('declares the same job counts as LifecycleStepDefinition.ALL', () => {
        const modelJobs = Object.fromEntries(
            [...parseMapEntries(source, 'NB_JOBS')].map(([token, value]) => [
                constants.get(token) ?? token,
                Number(value),
            ]),
        );

        expect(modelJobs).toEqual(expectedByModelName((definition) => definition.nbJobs));
    });

    it('declares the same audio requirement as LifecycleStepDefinition.ALL', () => {
        const modelAudioRequired = Object.fromEntries(
            [...parseMapEntries(source, 'IS_AUDIO_REQUIRED')].map(([token, value]) => [
                constants.get(token) ?? token,
                value === 'true',
            ]),
        );

        expect(modelAudioRequired).toEqual(expectedByModelName((definition) => definition.isAudioRequired));
    });

    it('declares the same dependencies as LifecycleStepDefinition.ALL', () => {
        const modelDependencies = Object.fromEntries(
            [...parseDependsOn(source, constants)].map(([modelName, dependencies]) => [modelName, dependencies.sort()]),
        );
        const expectedDependencies = expectedByModelName((definition) =>
            definition.dependsOn.map((key) => LifecycleStepDefinition.findByKey(key).modelName).sort(),
        );

        expect(modelDependencies).toEqual(expectedDependencies);
    });

    it('declares the same event names as LifecycleActionKind', () => {
        const eventConstants = ['RUN', 'FAIL_JOB', 'PAUSE', 'RESUME', 'CRASH', 'RESTART', 'BUMP_VERSION', 'FAIL_DESTROY'];
        const modelEvents = eventConstants.map((name) => constants.get(name)).sort();

        expect(modelEvents).toEqual(Object.values(LifecycleActionKind).sort());
    });
});
