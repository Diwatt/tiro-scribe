import type { DownloadState } from './DownloadState';

/** Download task DTO */
export interface DownloadTask {
    id: string;
    capability: string;
    language?: string;
    nbRetries: number;
    maxRetries: number;
    status: DownloadState;
    error?: Error;
    createdAt: Date;
    updatedAt: Date;
}
