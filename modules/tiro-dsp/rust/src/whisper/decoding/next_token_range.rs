/// The token ids the rules allow for one step, as two contiguous ranges: the
/// text side of the vocabulary and the timestamp side. A range whose first id
/// reaches its end id is closed for this step.
pub struct NextTokenRange {
    text_first_id: usize,
    text_end_id: usize,
    timestamps_first_id: usize,
    timestamps_end_id: usize,
}

impl NextTokenRange {
    pub fn allow_all(nb_tokens: usize) -> Self {
        Self::text_only(nb_tokens)
    }

    pub fn new(text_first_id: usize, text_end_id: usize, timestamps_first_id: usize, timestamps_end_id: usize) -> Self {
        Self {
            text_first_id,
            text_end_id,
            timestamps_first_id,
            timestamps_end_id,
        }
    }

    pub fn text_only(text_end_id: usize) -> Self {
        Self::new(0, text_end_id, 0, 0)
    }

    pub fn timestamps_only(timestamps_first_id: usize, timestamps_end_id: usize) -> Self {
        Self::new(0, 0, timestamps_first_id, timestamps_end_id)
    }

    pub fn get_text_end_id(&self) -> usize {
        self.text_end_id
    }

    pub fn get_text_first_id(&self) -> usize {
        self.text_first_id
    }

    pub fn get_timestamps_end_id(&self) -> usize {
        self.timestamps_end_id
    }

    pub fn get_timestamps_first_id(&self) -> usize {
        self.timestamps_first_id
    }
}
