import { type Href, router } from 'expo-router';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { type Route, type RouteParameterMap, RoutePath } from '@/Navigation';

/** The app's only navigation surface: named routes with parameters, never a hand-built path. */
export class AppRouter {
    public constructor(private readonly logger: AppLogger) {}

    public back(): void {
        try {
            if (router.canGoBack()) {
                router.back();
            } else {
                this.logger.warn('[AppRouter] Cannot go back, history stack is empty.');
            }
        } catch (error) {
            this.logger.error('[AppRouter] Failed to go back', error);
        }
    }

    /** Goes back when there is history to pop; replaces with home otherwise. */
    public backOrHome(): void {
        try {
            if (router.canGoBack()) {
                router.back();
                return;
            }
            this.replace(RoutePath.HOME);
        } catch (error) {
            this.logger.error('[AppRouter] Failed to leave the screen', error);
        }
    }

    /** Pushes a named route with its parameters onto the stack. */
    public open(route: Route, params: RouteParameterMap = {}): void {
        this.pushPath(route.getPath(params));
    }

    /** Replaces the current screen with a named route. */
    public replace(route: Route, params: RouteParameterMap = {}): void {
        this.replacePath(route.getPath(params));
    }

    private pushPath(path: string): void {
        try {
            router.push(path as Href<string>);
        } catch (error) {
            this.logger.error(`[AppRouter] Failed to push path: ${path}`, error);
        }
    }

    private replacePath(path: string): void {
        try {
            router.replace(path as Href<string>);
        } catch (error) {
            this.logger.error(`[AppRouter] Failed to replace path: ${path}`, error);
        }
    }
}

Container.register(AppRouter, () => new AppRouter(Container.get(AppLogger)));
