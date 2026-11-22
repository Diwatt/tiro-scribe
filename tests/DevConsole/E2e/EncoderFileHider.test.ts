import { EncoderFileHider } from '@/DevConsole/E2e/EncoderFileHider';

interface MockFileState {
    readonly files: Map<string, boolean>;
}

jest.mock('expo-file-system', () => {
    const files = new Map<string, boolean>();
    class MockFile {
        public readonly uri: string;

        public constructor(uri: string) {
            this.uri = uri;
        }

        public get exists(): boolean {
            return files.get(this.uri) ?? false;
        }

        public move(to: { uri: string }): void {
            files.set(to.uri, true);
            files.delete(this.uri);
        }
    }

    return { File: MockFile, files };
});

const mockedModule = jest.requireMock('expo-file-system') as { files: Map<string, boolean> };
const ENCODER_PATH = '/data/files/turbo_encode_xnnpack_8da8w-v2.pte';

const seedEncoder = (): void => {
    mockedModule.files.clear();
    mockedModule.files.set(`file://${ENCODER_PATH}`, true);
};

describe(EncoderFileHider, () => {
    beforeEach(() => {
        seedEncoder();
    });

    it('hides the encoder and reports it hidden', async () => {
        const hider = new EncoderFileHider(ENCODER_PATH);

        await hider.hide();

        expect(await hider.isHidden()).toBe(true);
        expect(mockedModule.files.has(`file://${ENCODER_PATH}.hidden-by-e2e`)).toBe(true);
    });

    it('show puts the encoder back at its original path', async () => {
        const hider = new EncoderFileHider(ENCODER_PATH);
        await hider.hide();

        await hider.show();

        expect(await hider.isHidden()).toBe(false);
        expect(mockedModule.files.get(`file://${ENCODER_PATH}`)).toBe(true);
    });

    it('show after a failed scenario puts the encoder back', async () => {
        const hider = new EncoderFileHider(ENCODER_PATH);
        const failingScenario = async (): Promise<never> => {
            await hider.hide();
            throw new Error('the drain crashed mid-run');
        };

        await expect(failingScenario()).rejects.toThrow('the drain crashed mid-run');
        await hider.show();

        expect(await hider.isHidden()).toBe(false);
        expect(mockedModule.files.get(`file://${ENCODER_PATH}`)).toBe(true);
    });

    it('show is a no-op when the encoder is not hidden', async () => {
        const hider = new EncoderFileHider(ENCODER_PATH);

        await hider.show();

        expect(mockedModule.files.get(`file://${ENCODER_PATH}`)).toBe(true);
        expect(await hider.isHidden()).toBe(false);
    });

    it('refuses to hide a missing encoder file', async () => {
        mockedModule.files.clear();
        const hider = new EncoderFileHider(ENCODER_PATH);

        await expect(hider.hide()).rejects.toMatchObject({ code: 'ENCODER_FILE_MISSING' });
    });
});
