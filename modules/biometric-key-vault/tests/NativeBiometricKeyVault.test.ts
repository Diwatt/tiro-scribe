import { jest } from '@jest/globals';

const mockRequireNativeModule = jest.fn();

jest.unstable_mockModule('expo-modules-core', () => ({
    requireNativeModule: mockRequireNativeModule,
}));

let NativeBiometricKeyVault: (typeof import('../src/NativeBiometricKeyVault'))['NativeBiometricKeyVault'];

beforeAll(async () => {
    ({ NativeBiometricKeyVault } = await import('../src/NativeBiometricKeyVault'));
});

const ALIAS = 'scribe_biometry_test-alias';
const PROMPT = 'Authenticate';
const CANCEL = 'Cancel';

const makeNativeMock = () => ({
    createKey: jest.fn(async () => undefined),
    wrap: jest.fn(async () => 'native-ciphertext'),
    unwrap: jest.fn(async () => 'db-key'),
    deleteKey: jest.fn(async () => undefined),
});

describe('NativeBiometricKeyVault', () => {
    beforeEach(() => {
        mockRequireNativeModule.mockReset();
    });

    it('delegates every operation to the native module', async () => {
        const native = makeNativeMock();
        mockRequireNativeModule.mockReturnValue(native);
        const vault = new NativeBiometricKeyVault();

        await vault.createKey(ALIAS);
        await expect(vault.wrap(ALIAS, 'db-key', PROMPT, CANCEL)).resolves.toBe('native-ciphertext');
        await expect(vault.unwrap(ALIAS, 'native-ciphertext', PROMPT, CANCEL)).resolves.toBe('db-key');
        await vault.deleteKey(ALIAS);

        expect(native.createKey).toHaveBeenCalledWith(ALIAS);
        expect(native.wrap).toHaveBeenCalledWith(ALIAS, 'db-key', PROMPT, CANCEL);
        expect(native.unwrap).toHaveBeenCalledWith(ALIAS, 'native-ciphertext', PROMPT, CANCEL);
        expect(native.deleteKey).toHaveBeenCalledWith(ALIAS);
    });

    it('resolves the native module lazily and caches it', async () => {
        mockRequireNativeModule.mockReturnValue(makeNativeMock());
        const vault = new NativeBiometricKeyVault();

        expect(mockRequireNativeModule).not.toHaveBeenCalled();
        await vault.createKey(ALIAS);
        await vault.deleteKey(ALIAS);

        expect(mockRequireNativeModule).toHaveBeenCalledTimes(1);
        expect(mockRequireNativeModule).toHaveBeenCalledWith('BiometricKeyVault');
    });

    it('wraps a native load failure with the development-build guidance', async () => {
        mockRequireNativeModule.mockImplementation(() => {
            throw new Error('Cannot find native module');
        });
        const vault = new NativeBiometricKeyVault();

        await expect(vault.createKey(ALIAS)).rejects.toThrow('BiometricKeyVault native module unavailable');
        await expect(vault.createKey(ALIAS)).rejects.toThrow('Cannot find native module');
    });

    it('rejects when the native module resolves to nothing', async () => {
        mockRequireNativeModule.mockReturnValue(null);
        const vault = new NativeBiometricKeyVault();

        await expect(vault.createKey(ALIAS)).rejects.toThrow('initialization failed unexpectedly');
    });
});
