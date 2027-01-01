import ReactNativeBlobUtil from 'react-native-blob-util';
import { Container } from '@/Core/Container';
import { ScenarioException } from './Exception/ScenarioException';

/**
 * PackLocation - where the Mac pushes a pack: the app's external files directory
 * on Android (`/sdcard/Android/data/<applicationId>/files`, writable without
 * permission, reachable through `adb push`) or the documents directory on iOS
 * (`devicectl device copy`). Null when neither storage directory exists.
 */
export class PackLocation {
    public static readonly DIRECTORY_NAME = 'scenario';

    public getDirectoryPath(): string | null {
        const externalFilesDirectory = ReactNativeBlobUtil.fs.dirs.SDCardDir;
        const baseDirectory = externalFilesDirectory || ReactNativeBlobUtil.fs.dirs.DocumentDir;
        if (!baseDirectory) {
            return null;
        }

        return `${baseDirectory}/${PackLocation.DIRECTORY_NAME}`;
    }

    public getFilePath(relativePath: string): string {
        const directory = this.getDirectoryPath();
        if (directory === null) {
            throw new ScenarioException(
                `External app storage is unavailable, cannot resolve ${relativePath}`,
                'PACK_LOCATION_UNAVAILABLE',
            );
        }

        return `${directory}/${relativePath}`;
    }
}

Container.register(PackLocation, () => new PackLocation());
