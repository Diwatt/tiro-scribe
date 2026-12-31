import type { Therapist } from '@/Entity/Therapist';

/** Read access to the therapist row being created during onboarding; implemented by OnboardingState. */
export interface PendingTherapistProvider {
    getPendingTherapist(): Therapist | null;
}
