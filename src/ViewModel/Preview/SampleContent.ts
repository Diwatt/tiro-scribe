import { AppConfig } from '@/Core/AppConfig';
import { Container } from '@/Core/Container';

/**
 * SampleContent - the single switch of the screens drawn before their data
 * exists. On in development builds only: a delivered app never shows invented
 * content about a real subject. Every block it opens carries the sample tag.
 */
export class SampleContent {
    public constructor(private readonly config: AppConfig) {}

    public isShown(): boolean {
        return this.config.isDev;
    }
}

Container.register(SampleContent, () => new SampleContent(Container.get(AppConfig)));
