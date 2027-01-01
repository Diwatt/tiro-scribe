import { SpeechTurn } from '@/Entity/SpeechTurn';
import { SpeakerAttribution } from '@/Entity/Value/SpeakerAttribution';
import { SpeakerLineAssembler } from '@/Pipeline/Summary/SpeakerLineAssembler';
import { SummaryBlockBudget } from '@/Pipeline/Summary/Value/SummaryBlockBudget';
import type { SpeakerTurnLine } from '@/Pipeline/Summary/Value/SpeakerTurnLine';

const turnOf = (
    index: number,
    speaker: string,
    text: string,
    startTime = index * 1_000,
    endTime = startTime + 500,
): SpeechTurn => new SpeechTurn(`turn-${index}`, startTime, endTime, text, 0.9, new SpeakerAttribution(speaker));

const textsOf = (lines: readonly SpeakerTurnLine[]): string[] =>
    lines.map((line) => `${line.speakerLabel}: ${line.getText()}`);

describe(SpeakerLineAssembler, () => {
    const assembler = new SpeakerLineAssembler();
    const budget = new SummaryBlockBudget(1_000, 900_000, 8);

    it('merges the consecutive turns of one speaker into one line', () => {
        const turns = [
            turnOf(0, 'patient', 'je dors mal'),
            turnOf(1, 'patient', 'et je travaille trop'),
            turnOf(2, 'patient', 'le dimanche aussi'),
            turnOf(3, SpeechTurn.THERAPIST_SPEAKER_LABEL, 'et la nuit ?'),
            turnOf(4, 'patient', 'je me réveille à trois heures'),
            turnOf(5, 'patient', 'presque chaque nuit'),
        ];

        const lines = assembler.assemble(turns, budget);

        expect(textsOf(lines)).toEqual([
            'patient: je dors mal et je travaille trop le dimanche aussi',
            'therapist: et la nuit ?',
            'patient: je me réveille à trois heures presque chaque nuit',
        ]);
        expect(lines.map((line) => line.turns.length)).toEqual([3, 1, 2]);
        expect(lines[0].getStartTime()).toBe(0);
        expect(lines[0].getEndTime()).toBe(2_500);
    });

    it('leaves the blank turns out', () => {
        const turns = [
            turnOf(0, 'patient', 'je dors mal'),
            turnOf(1, 'patient', '   '),
            turnOf(2, 'patient', ''),
            turnOf(3, 'patient', 'le lundi'),
        ];

        expect(textsOf(assembler.assemble(turns, budget))).toEqual(['patient: je dors mal le lundi']);
    });

    it('cuts a run between original turns before the line outgrows one block', () => {
        const shortBudget = new SummaryBlockBudget(50, 900_000, 8);
        const turns = [
            turnOf(0, 'patient', 'a'.repeat(20)),
            turnOf(1, 'patient', 'b'.repeat(20)),
            turnOf(2, 'patient', 'c'.repeat(20)),
        ];

        const lines = assembler.assemble(turns, shortBudget);

        expect(lines.map((line) => line.turns.length)).toEqual([2, 1]);
        expect(lines.map((line) => line.getText())).toEqual(['a'.repeat(20) + ' ' + 'b'.repeat(20), 'c'.repeat(20)]);
    });

    it('cuts a run between original turns at the fifteen-minute cap', () => {
        const turns = [
            turnOf(0, 'patient', 'hier', 0),
            turnOf(1, 'patient', 'et avant', 400_000),
            turnOf(2, 'patient', 'ensuite', 950_000),
        ];

        const lines = assembler.assemble(turns, budget);

        expect(lines.map((line) => line.turns.length)).toEqual([2, 1]);
        expect(lines[1].getStartTime()).toBe(950_000);
    });

    it('keeps a single oversized turn whole', () => {
        const turns = [turnOf(0, 'patient', 'a'.repeat(2_000)), turnOf(1, 'patient', 'b')];

        const lines = assembler.assemble(turns, budget);

        expect(lines.map((line) => line.turns.length)).toEqual([1, 1]);
    });

    it('returns no line for an empty transcript', () => {
        expect(assembler.assemble([], budget)).toEqual([]);
    });
});
