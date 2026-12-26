use crate::tiro_dsp_exception::TiroDspException;

/// Row-major voiceprint vectors decoded from a little-endian float64 payload:
/// the exact double values the TypeScript splitter clusters on.
pub struct VoiceprintMatrix {
    values: Vec<f64>,
    nb_vectors: usize,
    dimension: usize,
}

impl VoiceprintMatrix {
    pub const BYTES_PER_VALUE: usize = 8;

    pub fn from_little_endian(bytes: &[u8], dimension: i64) -> Result<Self, TiroDspException> {
        let dimension = Self::validate_dimension(dimension)?;
        Self::validate_payload(bytes, dimension)?;
        let values = Self::decode_values(bytes)?;
        let nb_vectors = values.len() / dimension;

        Ok(Self {
            values,
            nb_vectors,
            dimension,
        })
    }

    pub fn get_dimension(&self) -> usize {
        self.dimension
    }

    pub fn get_nb_vectors(&self) -> usize {
        self.nb_vectors
    }

    pub fn get_values(&self) -> &[f64] {
        &self.values
    }

    fn decode_value(chunk: &[u8]) -> Result<f64, TiroDspException> {
        let encoded: [u8; Self::BYTES_PER_VALUE] = chunk
            .try_into()
            .map_err(|_| Self::invalid_input("voiceprint value must be eight bytes"))?;
        let value = f64::from_le_bytes(encoded);
        if !value.is_finite() {
            return Err(Self::invalid_input("voiceprints must hold finite values"));
        }

        Ok(value)
    }

    fn decode_values(bytes: &[u8]) -> Result<Vec<f64>, TiroDspException> {
        bytes
            .chunks_exact(Self::BYTES_PER_VALUE)
            .map(Self::decode_value)
            .collect()
    }

    fn invalid_input(detail: &str) -> TiroDspException {
        TiroDspException::InvalidInput {
            detail: detail.to_string(),
        }
    }

    fn validate_dimension(dimension: i64) -> Result<usize, TiroDspException> {
        let dimension = usize::try_from(dimension)
            .map_err(|_| Self::invalid_input("dimension must be positive"))?;
        if dimension == 0 {
            return Err(Self::invalid_input("dimension must be positive"));
        }

        Ok(dimension)
    }

    fn validate_payload(bytes: &[u8], dimension: usize) -> Result<(), TiroDspException> {
        if bytes.len() % Self::BYTES_PER_VALUE != 0 {
            return Err(Self::invalid_input(
                "voiceprints must be a little-endian float64 byte buffer",
            ));
        }
        if (bytes.len() / Self::BYTES_PER_VALUE) % dimension != 0 {
            return Err(Self::invalid_input(
                "voiceprint payload length must be a multiple of dimension",
            ));
        }

        Ok(())
    }
}
