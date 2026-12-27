import { Platform } from 'react-native';

/** Font families. SCRIPT is the runtime-loaded Parisienne face. */
export class FontFamily {
    public static readonly READING = Platform.select({ ios: 'Georgia', default: 'serif' });
    public static readonly SCRIPT = 'Parisienne_400Regular';
}
