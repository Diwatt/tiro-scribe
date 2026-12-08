import { AsrDecodeJournal } from '@/Pipeline/AsrDecodeJournal';
import { AsrSegmentDecodeReport } from '@/Pipeline/Value/AsrSegmentDecodeReport';

function makeReport(segmentIndex: number, encounterUuid = 'encounter-1'): AsrSegmentDecodeReport {
    return new AsrSegmentDecodeReport(encounterUuid, segmentIndex, 12, 30, 4, false, 0, null, 120, 900, 1020, 4, 'whisper');
}

describe(AsrDecodeJournal, () => {
    it('returns the added reports in order and empties the journal on clearReports', () => {
        const journal = new AsrDecodeJournal();
        journal.log(makeReport(0));
        journal.log(makeReport(1));

        const reports = journal.clearReports();

        expect(reports.map((report) => report.segmentIndex)).toEqual([0, 1]);
        expect(journal.clearReports()).toEqual([]);
    });

    it('keeps the reports of distinct encounters until one clearReports call returns them all', () => {
        const journal = new AsrDecodeJournal();
        journal.log(makeReport(0, 'encounter-a'));
        journal.log(makeReport(0, 'encounter-b'));

        const reports = journal.clearReports();

        expect(reports.map((report) => report.encounterUuid)).toEqual(['encounter-a', 'encounter-b']);
        expect(journal.clearReports()).toEqual([]);
    });
});
