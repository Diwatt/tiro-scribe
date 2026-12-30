import type { LoggerInstance } from 'react-native-logs';
import { AppConfig } from '@/Core/AppConfig';
import { Container } from '@/Core/Container';
import { DeviceLogLocation } from '@/Core/DeviceLogLocation';
import { TiroScribeException } from '@/Exception';
import { LogChannel } from './LogChannel';

/**
 * AppLogger – central react-native-logs singleton with env-aware defaults.
 * A registry of named channels, each with its own transport: the default
 * app channel (human lines, severity by environment) always exists and is
 * what getChannel() answers without a name, the tuning channel (one JSON
 * line per event in the journal file, always on) is reached by name.
 */
export class AppLogger {
    public static readonly DEFAULT_CHANNEL = 'app';
    public static readonly TUNING_CHANNEL = 'tuning';
    public static readonly TUNING_FILE_NAME = 'tuning-log.jsonl';

    private readonly channels: ReadonlyMap<string, LogChannel>;

    public constructor(config: AppConfig, deviceLogLocation: DeviceLogLocation) {
        this.channels = new Map<string, LogChannel>([
            [AppLogger.DEFAULT_CHANNEL, AppLogger.createAppChannel(config, deviceLogLocation)],
            [AppLogger.TUNING_CHANNEL, LogChannel.createTuning(AppLogger.TUNING_FILE_NAME)],
        ]);
    }

    /** The named channel - the default app channel when no name is given,
     * tuning for the journal: an unknown name is a programming error,
     * channels are declared here, never invented by callers.
     * @throws {TiroScribeException} When no channel carries this name. */
    public getChannel(name: string = AppLogger.DEFAULT_CHANNEL): LogChannel {
        const channel = this.channels.get(name);
        if (channel === undefined) {
            throw new TiroScribeException(`Unknown log channel: ${name}`, 'UNKNOWN_LOG_CHANNEL');
        }

        return channel;
    }

    // The AppLogger methods are the default app channel's: asking for no
    // channel answers the same destination.
    public debug(message: string, ...args: unknown[]): void {
        this.getChannel().debug(message, ...args);
    }

    public info(message: string, ...args: unknown[]): void {
        this.getChannel().info(message, ...args);
    }

    public warn(message: string, ...args: unknown[]): void {
        this.getChannel().warn(message, ...args);
    }

    public error(message: string, ...args: unknown[]): void {
        this.getChannel().error(message, ...args);
    }

    public extend(extension: string): LoggerInstance<string> {
        return this.getChannel().extend(extension);
    }

    public getExtensions(): string[] {
        return this.getChannel().getExtensions();
    }

    public setSeverity(level: string): string {
        return this.getChannel().setSeverity(level);
    }

    public getSeverity(): string {
        return this.getChannel().getSeverity();
    }

    public patchConsole(): void {
        this.getChannel().patchConsole();
    }

    /** The app channel: human lines, their own file behind adb in dev and in
     * scenario builds, errors only in a standard release. */
    private static createAppChannel(config: AppConfig, deviceLogLocation: DeviceLogLocation): LogChannel {
        if (!config.isDev && !config.isScenarioMode) {
            return LogChannel.createConsole('error');
        }

        return LogChannel.createConsole(
            'debug',
            deviceLogLocation.getLogPath(),
            deviceLogLocation.getPreviousLogPath(),
        );
    }
}

Container.register(
    AppLogger,
    () => new AppLogger(Container.get(AppConfig), Container.get(DeviceLogLocation)),
);
