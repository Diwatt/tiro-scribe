import { SpeechStatement } from 'on-device-speech';
import { Container } from '@/Core/Container';
import type { SpeechTrackStatement } from '@/Entity/SpeechTrackStatement';
import { PipelineException } from '@/Exception';
import { SpeechTrackStatementRepository } from '@/Repository/SpeechTrackStatementRepository';
import { Track } from './Value/Track';
import { TrackMode } from './Value/TrackMode';

/**
 * TrackStatementReader - rebuilds the collation tracks of one encounter from the
 * persisted statements (J3.2 tranche A2). Every bound is shifted by the engine's
 * origin, so a native word lines up with the Whisper turn of the same moment.
 * Tracks come ordered by capability, then sourceId: the first one dates a word.
 */
export class TrackStatementReader {
    private static readonly MODES = [TrackMode.Complete, TrackMode.Partial, TrackMode.Absent];

    public constructor(private readonly repository: SpeechTrackStatementRepository) {}

    public async readTracks(encounterId: string): Promise<Track[]> {
        const statements = await this.repository.findByEncounter(encounterId);
        const groups = new Map<string, { header: SpeechTrackStatement; rows: SpeechTrackStatement[] }>();
        for (const statement of statements) {
            const group = groups.get(statement.getSourceId());
            if (group === undefined) {
                groups.set(statement.getSourceId(), { header: statement, rows: [statement] });
                continue;
            }
            group.rows.push(statement);
        }
        const tracks = [...groups.values()].map((group) =>
            new Track(
                group.header.getSourceId(),
                TrackStatementReader.getModeOf(group.header.getMode()),
                group.rows.map((row) => TrackStatementReader.getStatementOf(row)),
            ),
        );
        tracks.sort(TrackStatementReader.compareTracks);

        return tracks;
    }

    private static compareTracks(first: Track, second: Track): number {
        const rankDelta = TrackStatementReader.MODES.indexOf(first.mode) - TrackStatementReader.MODES.indexOf(second.mode);
        if (rankDelta !== 0) {
            return rankDelta;
        }

        return first.sourceId.localeCompare(second.sourceId);
    }

    private static getModeOf(value: string): TrackMode {
        if (!(Object.values(TrackMode) as string[]).includes(value)) {
            throw new PipelineException(`The persisted speech track mode "${value}" is unknown`);
        }

        return value as TrackMode;
    }

    private static getStatementOf(row: SpeechTrackStatement): SpeechStatement {
        const originMs = row.getOriginMs();
        try {
            return SpeechStatement.fromNative({
                text: row.getText(),
                startMs: row.getStartMs() + originMs,
                endMs: row.getEndMs() + originMs,
                words: row.getWords().map((word) => ({
                    text: word.text,
                    startMs: word.startMs + originMs,
                    endMs: word.endMs + originMs,
                    confidence: word.confidence,
                })),
            });
        } catch (error) {
            throw new PipelineException(
                `The persisted speech track statement ${row.getUuid()} carries an invalid payload`,
                error as Error,
            );
        }
    }
}

Container.register(
    TrackStatementReader,
    () => new TrackStatementReader(Container.get(SpeechTrackStatementRepository)),
);
