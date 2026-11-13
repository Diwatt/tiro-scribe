/**
 * expo-file-system mock
 *
 * Delegates to the real package: under jest-expo the native module resolves to
 * expo-file-system's in-memory implementation (expo-file-system/mocks), so the
 * class-based API (File, Directory, Paths) works against a real in-memory
 * filesystem in every test that does not override the module itself.
 */
const actual = jest.requireActual('expo-file-system') as Record<string, unknown>;

export const expoFileSystemMock = actual;
