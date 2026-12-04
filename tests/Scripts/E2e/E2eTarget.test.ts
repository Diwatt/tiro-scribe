import { E2eTarget } from '../../../scripts/E2e/E2eTarget';

describe(E2eTarget, () => {
    it('resolves each known target by its name', () => {
        expect(E2eTarget.fromName('android')).toBe(E2eTarget.ANDROID);
        expect(E2eTarget.fromName('ios')).toBe(E2eTarget.IOS);
    });

    it('refuses an unknown target and names the known ones', () => {
        expect(() => E2eTarget.fromName('windows')).toThrow(
            "Unknown target 'windows'. Known targets: android, pixel, ios",
        );
    });

    it('derives the agent-device pin file from the name of the target', () => {
        expect(E2eTarget.ANDROID.getDeviceConfigPath()).toBe('agent-device.android.json');
        expect(E2eTarget.IOS.getDeviceConfigPath()).toBe('agent-device.ios.json');
    });

    it('pins the suite, the session and the default flow of the Android target', () => {
        expect(E2eTarget.ANDROID.name).toBe('android');
        expect(E2eTarget.ANDROID.suiteFlowPattern).toBe('e2e/flows/*.ad');
        expect(E2eTarget.ANDROID.sessionName).toBe('tiro-e2e');
        expect(E2eTarget.ANDROID.defaultFlowPath).toBe('e2e/flows/a-extract-x10.ad');
    });

    it('pins the suite, the session and the default flow of the iOS target', () => {
        expect(E2eTarget.IOS.name).toBe('ios');
        expect(E2eTarget.IOS.suiteFlowPattern).toBe('e2e/flows/ios/*.ad');
        expect(E2eTarget.IOS.sessionName).toBe('tiro-e2e-ios');
        expect(E2eTarget.IOS.defaultFlowPath).toBe('e2e/flows/ios/a-complete-transcription.ad');
    });
});
