/**
 * ServicesContext - Provides AI services to the app
 */

import { createContext, useContext } from 'react';

import type { BiocodeGenerator } from '../InferenceModel/SpeakerRecognition/BiocodeGenerator';

/**
 * Types only—the speaker processor is not loaded at app start.
 * Transcript, Biocode, NER will be wired when those features are added.
 */
export interface ServicesContextType {
    speakerProcessor: BiocodeGenerator | null;
}

export const ServicesContext = createContext<ServicesContextType>({
    speakerProcessor: null,
});

export function useServices(): ServicesContextType {
    return useContext(ServicesContext);
}
