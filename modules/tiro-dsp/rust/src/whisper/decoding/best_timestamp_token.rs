/// What reading the allowed timestamp tokens measured: the best timestamp
/// token and the combined score of the whole range.
pub struct BestTimestampToken {
    best_timestamp_token_id: i64,
    best_timestamp_token_score: f64,
    combined_timestamp_score: f64,
}

impl BestTimestampToken {
    pub fn new(best_timestamp_token_id: i64, best_timestamp_token_score: f64, combined_timestamp_score: f64) -> Self {
        Self {
            best_timestamp_token_id,
            best_timestamp_token_score,
            combined_timestamp_score,
        }
    }

    pub fn get_best_timestamp_token_id(&self) -> i64 {
        self.best_timestamp_token_id
    }

    pub fn get_best_timestamp_token_score(&self) -> f64 {
        self.best_timestamp_token_score
    }

    pub fn get_combined_timestamp_score(&self) -> f64 {
        self.combined_timestamp_score
    }
}
