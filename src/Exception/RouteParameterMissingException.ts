import { TiroScribeException } from './TiroScribeException';

export class RouteParameterMissingException extends TiroScribeException {
    public constructor(routeName: string, parameter: string) {
        super(
            `Route ${routeName} misses the parameter: ${parameter}`,
            'ROUTE_PARAMETER_MISSING',
            undefined,
            { routeName, parameter },
        );
        this.name = 'RouteParameterMissingException';
    }
}
