import * as Device from 'expo-device';
import { Paths } from 'expo-file-system';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { SystemVerifierException } from '@/Exception';
import { ErrorMessage } from '@/Exception';

/**
 * ModelRequirementEvaluator - evaluates "Module.Property operator literal" constraints
 * against expo-device and expo-file-system Paths. Operators: >=, <=, ==, !=, >, <;
 * single-quoted strings are accepted.
 */
export class ModelRequirementEvaluator {
    // Supported modules mapping
    private readonly supportedModules: Record<string, typeof Device | typeof Paths> = {
        // biome-ignore lint/style/useNamingConvention: Device key intentionally uses PascalCase to mirror expo-device API
        Device,
        // biome-ignore lint/style/useNamingConvention: Paths key intentionally uses PascalCase to mirror expo-file-system API
        Paths,
    };

    private readonly operators = ['>=', '<=', '==', '!=', '>', '<'] as const;

    public constructor(private readonly logger: AppLogger) {}

    /**
     * True when requirements is empty or every requirement is satisfied.
     */
    public async isSupported(requirements?: Record<string, string>): Promise<boolean> {
        if (!requirements || Object.keys(requirements).length === 0) {
            return true;
        }

        for (const [path, expr] of Object.entries(requirements)) {
            let actual: unknown;

            try {
                actual = await this.resolveModuleProperty(path);
            } catch (err) {
                // resolution / invocation error -> not supported
                const msg = ErrorMessage.describe(err);
                this.logger.debug(`[ModelRequirementEvaluator] ${msg}`);
                return false;
            }

            const operator = this.operators.find((o) => expr.startsWith(o));
            if (!operator) {
                this.logger.debug(`[ModelRequirementEvaluator] Invalid requirement expression (missing operator): ${expr}`);
                return false;
            }

            const raw = expr.slice(operator.length);
            const expected = this.parseRawValue(raw);

            if (!this.isSatisfied(operator, actual, expected)) {
                this.logger.debug(
                    `[ModelRequirementEvaluator] Requirement failed for ${path}: actual=${String(actual)} operator=${operator} expected=${String(
                        expected,
                    )}`,
                );
                return false;
            }
        }

        return true;
    }

    /**
     * Resolves and awaits a Module.Property path; throws SystemVerifierException on failure.
     */
    private async resolveModuleProperty(path: string): Promise<unknown> {
        const parts = path.split('.');

        if (parts.length !== 2) {
            throw SystemVerifierException.invalidPathFormat(path, 'Module.Property');
        }

        const [moduleName, propertyName] = parts;
        const targetModule = this.supportedModules[moduleName as keyof typeof this.supportedModules];
        if (!targetModule) {
            throw SystemVerifierException.unsupportedModule(moduleName);
        }

        const property = Reflect.get(targetModule, propertyName);
        if (property === undefined) {
            throw SystemVerifierException.missingProperty(propertyName, moduleName);
        }

        if (typeof property === 'function') {
            try {
                return await property.call(targetModule);
            } catch (err) {
                const cause = err instanceof Error ? err : new Error(String(err));
                throw SystemVerifierException.methodInvocationFailed(path, cause);
            }
        }

        return property;
    }

    /**
     * Parses a JSON literal, accepting single-quoted strings; falls back to the trimmed text.
     */
    private parseRawValue(raw: string): unknown {
        const trimmed = raw.trim();
        // convert single-quoted string to double-quoted for JSON.parse
        const normalized = trimmed.replace(/^'(.*)'$/, '"$1"');
        try {
            return JSON.parse(normalized);
        } catch {
            return trimmed;
        }
    }

    /**
     * Equality is strict; ordering compares numerically and is false when non-numeric.
     */
    private isSatisfied(op: string, actual: unknown, expected: unknown): boolean {
        if (op === '==' || op === '!=') {
            const eq = this.isSame(actual, expected);
            return op === '==' ? eq : !eq;
        }

        // ordering ops -> numeric coercion
        const aNum = this.toNumberOrNull(actual);
        const eNum = this.toNumberOrNull(expected);
        if (aNum === null || eNum === null) {
            this.logger.debug(
                `[ModelRequirementEvaluator] Ordered comparison requires numeric operands. actual=${String(
                    actual,
                )} expected=${String(expected)} op=${op}`,
            );
            return false;
        }

        switch (op) {
            case '>=':
                return aNum >= eNum;
            case '<=':
                return aNum <= eNum;
            case '>':
                return aNum > eNum;
            case '<':
                return aNum < eNum;
            default:
                this.logger.warn(`[ModelRequirementEvaluator] Unsupported operator: ${op}`);
                return false;
        }
    }

    private toNumberOrNull(v: unknown): number | null {
        if (typeof v === 'number') {
            return v;
        }
        if (typeof v === 'string') {
            const n = Number(v.trim());
            return Number.isFinite(n) ? n : null;
        }
        if (typeof v === 'boolean') {
            return v ? 1 : 0;
        }
        return null;
    }

    private isSame(a: unknown, b: unknown): boolean {
        if (a === b) {
            return true;
        }
        if (a && b && typeof a === 'object' && typeof b === 'object') {
            try {
                return JSON.stringify(a) === JSON.stringify(b);
            } catch {
                return false;
            }
        }
        return false;
    }
}

// Register in the DI container
Container.register(ModelRequirementEvaluator, () => new ModelRequirementEvaluator(Container.get(AppLogger)));