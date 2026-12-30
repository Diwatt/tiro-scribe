jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import type { AppLogger } from '@/Core/AppLogger';
import { Encounter, EncounterSummary, SpeechTurn, Transcription } from '@/Entity';
import { SharingUnavailableException } from '@/Exception';
import { Localization } from '@/Localization';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { EncounterDocumentExporter } from '@/ViewModel/Encounter/Export/EncounterDocumentExporter';
import { EncounterExportFormat, EncounterExportOptions } from '@/ViewModel/Encounter/Export/Value/EncounterExportOptions';
import { EncounterExportState } from '@/ViewModel/Encounter/Export/EncounterExportState';

dayjs.extend(utc);

const localization = new Localization();
const ll = localization.getLL();
const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

const ENCOUNTER_UUID = '11111111-2222-3333-4444-555555555555';
const ENCOUNTER = new Encounter({ therapistId: 'therapist-1', uuid: ENCOUNTER_UUID, createdAt: dayjs.utc('2026-11-04T10:30:00.000Z') });
const TRANSCRIPTION = new Transcription({
    encounterId: ENCOUNTER_UUID,
    speechTurns: [new SpeechTurn('turn-1', 0, 1_000, 'Hello.', 'patient', 0.9)],
});
const COMPLETE_SUMMARY = new EncounterSummary({
    encounterId: ENCOUNTER_UUID,
    text: 'The patient feels better.',
    isComplete: true,
});
const INCOMPLETE_SUMMARY = new EncounterSummary({
    encounterId: ENCOUNTER_UUID,
    text: 'Partial.',
    isComplete: false,
});

const makeState = () => {
    const repository = {
        findOne: jest.fn().mockResolvedValue(ENCOUNTER),
        findTranscription: jest.fn().mockResolvedValue(TRANSCRIPTION),
        findEncounterSummary: jest.fn().mockResolvedValue(COMPLETE_SUMMARY),
    };
    const exporter = { share: jest.fn().mockResolvedValue(undefined) };
    const logger = makeLogger();
    const state = new EncounterExportState(
        repository as unknown as EncounterRepository,
        exporter as unknown as EncounterDocumentExporter,
        localization,
        logger,
    );

    return { state, repository, exporter, logger };
};

describe('EncounterExportState.load', () => {
    it('defaults to PDF with the available sections checked', async () => {
        const { state, repository } = makeState();

        await state.load(ENCOUNTER_UUID);

        expect(repository.findOne).toHaveBeenCalledWith({ uuid: ENCOUNTER_UUID });
        expect(state.format$.get()).toBe(EncounterExportFormat.Pdf);
        expect(state.isTranscriptAvailable$.get()).toBe(true);
        expect(state.isSummaryAvailable$.get()).toBe(true);
        expect(state.hasTranscript$.get()).toBe(true);
        expect(state.hasSummary$.get()).toBe(true);
        expect(state.hasMetadata$.get()).toBe(false);
        expect(state.error$.get()).toBeNull();
    });

    it('disables an absent transcription and an incomplete summary', async () => {
        const { state, repository } = makeState();
        repository.findTranscription.mockResolvedValue(null);
        repository.findEncounterSummary.mockResolvedValue(INCOMPLETE_SUMMARY);

        await state.load(ENCOUNTER_UUID);

        expect(state.isTranscriptAvailable$.get()).toBe(false);
        expect(state.isSummaryAvailable$.get()).toBe(false);
        expect(state.hasTranscript$.get()).toBe(false);
        expect(state.hasSummary$.get()).toBe(false);
    });

    it('resets the previous choices before loading another encounter', async () => {
        const { state } = makeState();
        await state.load(ENCOUNTER_UUID);
        state.selectFormat(EncounterExportFormat.Text);
        state.setHasMetadata(true);

        await state.load(ENCOUNTER_UUID);

        expect(state.format$.get()).toBe(EncounterExportFormat.Pdf);
        expect(state.hasMetadata$.get()).toBe(false);
    });

    it('shows the load failure notice and logs it', async () => {
        const { state, repository, logger } = makeState();
        repository.findOne.mockResolvedValue(null);

        await state.load(ENCOUNTER_UUID);

        expect(state.error$.get()).toBe(ll.exportSheet.loadFailed());
        expect(state.isTranscriptAvailable$.get()).toBe(false);
        expect(logger.error).toHaveBeenCalledWith('[EncounterExportState] load failed', {
            encounterUuid: ENCOUNTER_UUID,
            message: `Encounter not found: ${ENCOUNTER_UUID}`,
        });
    });
});

describe('EncounterExportState choices', () => {
    it('stores the selected format', async () => {
        const { state } = makeState();
        await state.load(ENCOUNTER_UUID);

        state.selectFormat(EncounterExportFormat.Text);

        expect(state.format$.get()).toBe(EncounterExportFormat.Text);
    });

    it('toggles the metadata section', async () => {
        const { state } = makeState();
        await state.load(ENCOUNTER_UUID);

        state.setHasMetadata(true);

        expect(state.hasMetadata$.get()).toBe(true);
    });

    it('accepts a summary choice only when the summary is available', async () => {
        const { state, repository } = makeState();
        repository.findEncounterSummary.mockResolvedValue(null);
        await state.load(ENCOUNTER_UUID);

        state.setHasSummary(true);

        expect(state.hasSummary$.get()).toBe(false);
    });

    it('keeps the summary choice when the summary is available', async () => {
        const { state } = makeState();
        await state.load(ENCOUNTER_UUID);

        state.setHasSummary(false);
        state.setHasSummary(true);

        expect(state.hasSummary$.get()).toBe(true);
    });

    it('accepts a transcript choice only when the transcript is available', async () => {
        const { state, repository } = makeState();
        repository.findTranscription.mockResolvedValue(null);
        await state.load(ENCOUNTER_UUID);

        state.setHasTranscript(true);

        expect(state.hasTranscript$.get()).toBe(false);
    });

    it('keeps the transcript choice when the transcript is available', async () => {
        const { state } = makeState();
        await state.load(ENCOUNTER_UUID);

        state.setHasTranscript(false);
        state.setHasTranscript(true);

        expect(state.hasTranscript$.get()).toBe(true);
    });

    it('has a selection only for a checked and available section', async () => {
        const { state, repository } = makeState();
        repository.findEncounterSummary.mockResolvedValue(null);
        await state.load(ENCOUNTER_UUID);
        state.setHasTranscript(false);

        expect(state.hasSelection()).toBe(false);

        state.setHasMetadata(true);

        expect(state.hasSelection()).toBe(true);
    });
});

describe('EncounterExportState.share', () => {
    it('does nothing while nothing is checked', async () => {
        const { state, repository, exporter } = makeState();
        repository.findTranscription.mockResolvedValue(null);
        repository.findEncounterSummary.mockResolvedValue(null);
        await state.load(ENCOUNTER_UUID);

        await state.share();

        expect(exporter.share).not.toHaveBeenCalled();
        expect(state.isBusy$.get()).toBe(false);
    });

    it('does nothing before any load', async () => {
        const { state, exporter } = makeState();

        await state.share();

        expect(exporter.share).not.toHaveBeenCalled();
    });

    it('shares the chosen options, flags busy during the call and clears the previous notice', async () => {
        const { state, exporter } = makeState();
        await state.load(ENCOUNTER_UUID);
        state.error$.set('previous failure');
        state.selectFormat(EncounterExportFormat.Text);
        state.setHasSummary(false);
        state.setHasMetadata(true);
        let isBusyDuringShare = false;
        exporter.share.mockImplementation(async () => {
            isBusyDuringShare = state.isBusy$.get();
        });

        await state.share();

        expect(isBusyDuringShare).toBe(true);
        expect(state.isBusy$.get()).toBe(false);
        expect(state.error$.get()).toBeNull();
        expect(exporter.share).toHaveBeenCalledWith(
            ENCOUNTER,
            TRANSCRIPTION,
            COMPLETE_SUMMARY,
            new EncounterExportOptions(EncounterExportFormat.Text, true, false, true),
        );
    });

    it('ignores a second share while the first is still in flight', async () => {
        const { state, exporter } = makeState();
        await state.load(ENCOUNTER_UUID);
        let finishFirstShare: () => void = () => undefined;
        exporter.share.mockImplementation(
            () =>
                new Promise<void>((resolve) => {
                    finishFirstShare = resolve;
                }),
        );

        const firstShare = state.share();
        await state.share();
        finishFirstShare();
        await firstShare;

        expect(exporter.share).toHaveBeenCalledTimes(1);
    });

    it('shows the unavailable notice and keeps the choices when sharing is refused', async () => {
        const { state, exporter, logger } = makeState();
        await state.load(ENCOUNTER_UUID);
        state.setHasMetadata(true);
        exporter.share.mockRejectedValue(new SharingUnavailableException());

        await state.share();

        expect(state.error$.get()).toBe(ll.exportSheet.shareUnavailable());
        expect(state.hasTranscript$.get()).toBe(true);
        expect(state.hasMetadata$.get()).toBe(true);
        expect(state.isBusy$.get()).toBe(false);
        expect(logger.warn).toHaveBeenCalledWith('[EncounterExportState] sharing unavailable');
    });

    it('shows the failure notice and logs an unexpected share error', async () => {
        const { state, exporter, logger } = makeState();
        await state.load(ENCOUNTER_UUID);
        exporter.share.mockRejectedValue(new Error('share failed'));

        await state.share();

        expect(state.error$.get()).toBe(ll.exportSheet.shareFailed());
        expect(state.isBusy$.get()).toBe(false);
        expect(logger.error).toHaveBeenCalledWith('[EncounterExportState] share failed', {
            message: 'share failed',
        });
    });

    it('logs a non-error rejection as its string form', async () => {
        const { state, exporter, logger } = makeState();
        await state.load(ENCOUNTER_UUID);
        exporter.share.mockRejectedValue('raw failure');

        await state.share();

        expect(logger.error).toHaveBeenCalledWith('[EncounterExportState] share failed', {
            message: 'raw failure',
        });
    });
});
