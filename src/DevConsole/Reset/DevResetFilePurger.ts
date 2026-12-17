import { Directory, File, Paths } from 'expo-file-system';
import { Container } from '@/Core/Container';

/**
 * DevResetFilePurger - deletes the generated audio files of a reset: the
 * encrypted recordings (.dat) at the documents root and the export dumps.
 * Source fixtures (.wav) and downloaded models are never touched.
 */
export class DevResetFilePurger {
    public async purge(): Promise<number> {
        let nbDeletedFiles = 0;
        nbDeletedFiles += await this.purgeDirectory(new Directory(Paths.document.uri), (name) =>
            DevResetFilePurger.isGeneratedAudioFileName(name),
        );
        nbDeletedFiles += await this.purgeDirectory(
            new Directory(`${Paths.document.uri}exports`),
            (name) => DevResetFilePurger.isGeneratedExportFileName(name),
        );

        return nbDeletedFiles;
    }

    public static isGeneratedAudioFileName(name: string): boolean {
        return name.endsWith('.dat');
    }

    public static isGeneratedExportFileName(name: string): boolean {
        return name.endsWith('.json');
    }

    private async purgeDirectory(directory: Directory, isGeneratedFileName: (name: string) => boolean): Promise<number> {
        if (!directory.exists) {
            return 0;
        }
        let nbDeletedFiles = 0;
        for (const entry of directory.list()) {
            if (entry instanceof File && isGeneratedFileName(entry.name)) {
                entry.delete();
                nbDeletedFiles += 1;
            }
        }

        return nbDeletedFiles;
    }
}

Container.register(DevResetFilePurger, () => new DevResetFilePurger());
