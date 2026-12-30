import ReactNativeBlobUtil from 'react-native-blob-util';
import { Container } from '@/Core/Container';

/**
 * DeviceLogLocation - the app log path that `adb pull` reaches: the external
 * files directory on Android (`/sdcard/Android/data/<id>/files/logs/app.log`),
 * the documents directory elsewhere. The blob util owns the file: expo-file
 * system refuses to create one outside its own sandbox.
 */
export class DeviceLogLocation {
    public static readonly DIRECTORY_NAME = 'logs';
    public static readonly FILE_NAME = 'app.log';
    public static readonly PREVIOUS_FILE_NAME = 'app.previous.log';

    public getLogPath(): string {
        return `${this.getDirectoryPath()}/${DeviceLogLocation.FILE_NAME}`;
    }

    public getPreviousLogPath(): string {
        return `${this.getDirectoryPath()}/${DeviceLogLocation.PREVIOUS_FILE_NAME}`;
    }

    private getDirectoryPath(): string {
        const externalFilesDirectory = ReactNativeBlobUtil.fs.dirs.SDCardDir;
        const base = externalFilesDirectory || ReactNativeBlobUtil.fs.dirs.DocumentDir;

        return `${base}/${DeviceLogLocation.DIRECTORY_NAME}`;
    }
}

Container.register(DeviceLogLocation, () => new DeviceLogLocation());
