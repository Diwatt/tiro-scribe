/** The E2E scenarios the dev console can run; values are the run-id prefixes. */
export enum E2eScenario {
    VadChunkingDiagnosis = 'vad-chunking-diagnosis',
    CompleteTranscription = 'a-complete-transcription',
    SecondRecordingDuringDrain = 'b-second-during-drain',
    ModelUnavailable = 'd-model-unavailable',
    ThermalWait = 'e-thermal-wait',
    ChargingWait = 'e-charging-wait',
}
