/** The engine the bench asks the platform for: the iOS side picks between
 * SpeechTranscriber and DictationTranscriber; Android always runs the
 * on-device SpeechRecognizer and ignores it. */
export enum SpeechEngine {
    SpeechTranscriber = 'speech-transcriber',
    DictationTranscriber = 'dictation-transcriber',
}
