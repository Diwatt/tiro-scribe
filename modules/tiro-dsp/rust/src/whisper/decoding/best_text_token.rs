/// What reading the allowed text tokens measured: the best score before any
/// token is excluded, the best token that may be picked and the exact
/// log-sum-exp of the allowed text scores.
pub struct BestTextToken {
    best_raw_text_score: f64,
    best_text_token_id: i64,
    best_text_token_score: f64,
    text_log_sum_exp: f64,
}

impl BestTextToken {
    pub fn new(
        best_raw_text_score: f64,
        best_text_token_id: i64,
        best_text_token_score: f64,
        text_log_sum_exp: f64,
    ) -> Self {
        Self {
            best_raw_text_score,
            best_text_token_id,
            best_text_token_score,
            text_log_sum_exp,
        }
    }

    pub fn get_best_raw_text_score(&self) -> f64 {
        self.best_raw_text_score
    }

    pub fn get_best_text_token_id(&self) -> i64 {
        self.best_text_token_id
    }

    pub fn get_best_text_token_score(&self) -> f64 {
        self.best_text_token_score
    }

    pub fn get_text_log_sum_exp(&self) -> f64 {
        self.text_log_sum_exp
    }
}
