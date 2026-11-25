import { AsrDecodeJournal } from '@/Pipeline/AsrDecodeJournal';
import { AsrWindowDecodeReport } from '@/Pipeline/AsrWindowDecodeReport';

function makeReport(windowIndex: number, encounterUuid = 'encounter-1'): AsrWindowDecodeReport {
    return new AsrWindowDecodeReport(encounterUuid, windowIndex, 12, 30, 4, false, 0, null, 120, 900, 1020, 4, 'whisper');
}

describe(AsrDecodeJournal, () => {
    it('returns the recorded reports in order and empties the journal on removeReports', () => {
        const journal = new AsrDecodeJournal();
        journal.record(makeReport(0));
        journal.record(makeReport(1));

        const reports = journal.removeReports();

        expect(reports.map((report) => report.windowIndex)).toEqual([0, 1]);
        expect(journal.removeReports()).toEqual([]);
    });

    it('keeps the reports of distinct encounters until one removeReports call returns them all', () => {
        const journal = new AsrDecodeJournal();
        journal.record(makeReport(0, 'encounter-a'));
        journal.record(makeReport(0, 'encounter-b'));

        const reports = journal.removeReports();

        expect(reports.map((report) => report.encounterUuid)).toEqual(['encounter-a', 'encounter-b']);
        expect(journal.removeReports()).toEqual([]);
    });
});
