/** The native module is not part of this build: a development client without
 * the module compiled in, or Expo Go. */
export class NativeModuleUnavailableException extends Error {
    public constructor(message: string) {
        super(message);
        this.name = 'NativeModuleUnavailableException';
    }
}
