/** DiskSpaceAvailability - the free space left on the device as a consumer reads it. */
export interface DiskSpaceAvailability {
    /** The latest free-space reading in bytes; null while the platform cannot answer. */
    getAvailableDiskBytes(): number | null;
}
