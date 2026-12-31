/**
 * Onboarding route – Welcome fork first (Expo Router): start opens the
 * wizard. The wizard lives in src/Screen/Onboarding/Screen.tsx.
 */

import type React from 'react';
import { useState } from 'react';
import { OnboardingScreen, WelcomeScreen } from '@/Screen';

export default function OnboardingRoute(): React.JSX.Element {
    const [hasStarted, setIsStarted] = useState(false);

    if (hasStarted) {
        return <OnboardingScreen onBack={() => setIsStarted(false)} />;
    }

    return <WelcomeScreen onStart={() => setIsStarted(true)} />;
}
