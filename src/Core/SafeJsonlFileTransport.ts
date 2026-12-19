import { type File, FileMode } from 'expo-file-system';
import type { transportFunctionType } from 'react-native-logs';

/**
 * SafeJsonlFileTransport - the tuning journal's file transport: appends one
 * line per log over a serialized promise chain, awaiting the native write
 * before closing its handle (react-native-logs' fileAsyncTransport closes
 * first, rejecting the pending write).
 */
export class SafeJsonlFileTransport {
    public readonly write: transportFunctionType<object> = (props) => {
        this.enqueue(`${props.msg}\n`);
    };

    private readonly encoder = new TextEncoder();
    private writeQueue: Promise<void> = Promise.resolve();

    public constructor(private readonly logFile: File) {}

    /** Resolves once every queued line has been written or dropped. */
    public async flush(): Promise<void> {
        await this.writeQueue;
    }

    private async appendLine(line: string): Promise<void> {
        if (!this.logFile.exists) {
            this.logFile.create({ intermediates: true });
        }
        const fileHandler = this.logFile.open(FileMode.Append);
        try {
            fileHandler.offset = fileHandler.size ?? 0;
            await fileHandler.writeBytes(this.encoder.encode(line));
        } finally {
            fileHandler.close();
        }
    }

    private enqueue(line: string): void {
        this.writeQueue = this.writeQueue.then(() => this.appendLine(line)).catch(() => {
            // a failed write is dropped: it never rejects the caller or blocks the next line
        });
    }
}
