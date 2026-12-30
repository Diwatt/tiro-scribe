import ReactNativeBlobUtil from 'react-native-blob-util';
import type { transportFunctionType } from 'react-native-logs';

/**
 * SafeAppendFileTransport - the app log file writer: appends one line at a
 * time over a serialized promise chain, creating its directory on the way.
 */
export class SafeAppendFileTransport {
    public readonly write: transportFunctionType<object> = (props) => {
        this.enqueue(`${props.msg}\n`);
    };

    private writeQueue: Promise<void> = Promise.resolve();

    public constructor(
        private readonly logPath: string,
        private readonly previousLogPath: string | null,
    ) {}

    /** Rotates the previous run's file aside at boot: queued before any line
     * the same run logs. */
    public reset(): void {
        this.writeQueue = this.writeQueue.then(() => this.rotate()).catch(() => undefined);
    }

    /** Resolves once every queued line has been written or dropped. */
    public async flush(): Promise<void> {
        await this.writeQueue;
    }

    private async appendLine(line: string): Promise<void> {
        await SafeAppendFileTransport.ensureDirectory(this.logPath);
        await ReactNativeBlobUtil.fs.appendFile(this.logPath, line, 'utf8');
    }

    private enqueue(line: string): void {
        this.writeQueue = this.writeQueue.then(() => this.appendLine(line)).catch(() => undefined);
    }

    private async rotate(): Promise<void> {
        await SafeAppendFileTransport.ensureDirectory(this.logPath);
        if (this.previousLogPath !== null && (await ReactNativeBlobUtil.fs.exists(  this.logPath))) {
            await ReactNativeBlobUtil.fs.mv(this.logPath, this.previousLogPath);
        }
        await ReactNativeBlobUtil.fs.writeFile(this.logPath, '', 'utf8');
    }

    private static async ensureDirectory(logPath: string): Promise<void> {
        const directory = logPath.slice(0, logPath.lastIndexOf('/'));
        if (!(await ReactNativeBlobUtil.fs.exists(directory))) {
            await ReactNativeBlobUtil.fs.mkdir(directory);
        }
    }
}
