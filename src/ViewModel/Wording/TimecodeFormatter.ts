import dayjs from 'dayjs';
import duration from 'dayjs/plugin/duration';

dayjs.extend(duration);

/** TimecodeFormatter - a position in an encounter as minutes and seconds ('03:26'). */
export class TimecodeFormatter {
    public static getTimecode(startMs: number): string {
        const total = dayjs.duration(Math.max(0, startMs));

        return `${String(Math.floor(total.asMinutes())).padStart(2, '0')}:${total.format('ss')}`;
    }
}
