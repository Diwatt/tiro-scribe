export class MultiSelectTriggerLabel {
    public static readonly NO_SELECTION_LABEL = 'Select…';
    public static readonly MAX_LISTED_SELECTIONS = 3;
    public static readonly NB_HEAD_SELECTIONS = 2;

    public static resolve(
        selectedValues: readonly string[],
        options: readonly { value: string; label: string }[],
    ): string {
        const nbSelected = selectedValues.length;
        if (nbSelected === 0) {
            return MultiSelectTriggerLabel.NO_SELECTION_LABEL;
        }
        const selectedLabels = selectedValues
            .map((value) => options.find((option) => option.value === value)?.label ?? value)
            .filter(Boolean);
        if (nbSelected <= MultiSelectTriggerLabel.MAX_LISTED_SELECTIONS) {
            return selectedLabels.join(', ');
        }
        const headLabels = selectedLabels.slice(0, MultiSelectTriggerLabel.NB_HEAD_SELECTIONS);
        return `${headLabels.join(', ')} +${nbSelected - MultiSelectTriggerLabel.NB_HEAD_SELECTIONS} more`;
    }
}
