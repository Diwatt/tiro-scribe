import type { GrantedAdmission } from '@/Pipeline/Throttle/Value/GrantedAdmission';
import type { JobAdmission } from '@/Pipeline/Throttle/Value/JobAdmission';
import type { RefusedAdmission } from '@/Pipeline/Throttle/Value/RefusedAdmission';
import { Verdict } from '@/Pipeline/Throttle/Value/Verdict';
import type { WaitingAdmission } from '@/Pipeline/Throttle/Value/WaitingAdmission';
import { PipelineException } from '@/Exception';

/** AdmissionAssertion - asserts the verdict of an admission and hands it back narrowed. */
export class AdmissionAssertion {
    public static assertGranted(admission: JobAdmission): GrantedAdmission {
        if (admission.verdict !== Verdict.Granted) {
            throw new PipelineException(`expected a granted admission, got ${admission.verdict}`);
        }

        return admission;
    }

    public static assertRefused(admission: JobAdmission): RefusedAdmission {
        if (admission.verdict !== Verdict.Refused) {
            throw new PipelineException(`expected a refused admission, got ${admission.verdict}`);
        }

        return admission;
    }

    public static assertWaiting(admission: JobAdmission): WaitingAdmission {
        if (admission.verdict !== Verdict.Waiting) {
            throw new PipelineException(`expected a waiting admission, got ${admission.verdict}`);
        }

        return admission;
    }
}
