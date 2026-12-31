import { RouteParameterMissingException } from '@/Exception';
import type { RouteName } from './RouteName';

export type RouteParameterValue = string | number | boolean | null | undefined;

/** Parameters a route accepts: `:name` slots fill the path, the rest become the query string. */
export interface RouteParameterMap {
    readonly [name: string]: RouteParameterValue;
}

/** A named route: its path pattern and the URL built from its parameters. */
export class Route {
    private static readonly PARAMETER_PATTERN = /:([a-zA-Z][a-zA-Z0-9_]*)/g;

    public constructor(
        public readonly name: RouteName,
        public readonly pattern: string,
    ) {}

    /** Builds the URL: path parameters replace their `:name` slot, extra parameters become query parameters. */
    public getPath(params: RouteParameterMap = {}): string {
        const remaining = new Map(Object.entries(params));
        const path = this.pattern.replace(Route.PARAMETER_PATTERN, (_match: string, parameter: string) => {
            const value = remaining.get(parameter);
            remaining.delete(parameter);
            if (value === undefined || value === null) {
                throw new RouteParameterMissingException(this.name, parameter);
            }

            return encodeURIComponent(String(value));
        });
        const query = this.getQueryString(remaining);

        return query === '' ? path : `${path}?${query}`;
    }

    private getQueryString(remaining: ReadonlyMap<string, RouteParameterValue>): string {
        const pairs: string[] = [];
        for (const [name, value] of remaining) {
            if (value === undefined || value === null) {
                continue;
            }
            pairs.push(`${encodeURIComponent(name)}=${encodeURIComponent(String(value))}`);
        }

        return pairs.join('&');
    }
}
