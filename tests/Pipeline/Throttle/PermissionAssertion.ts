import { PipelineException } from '@/Exception';
import { Grant } from '@/Pipeline/Throttle/Value/Grant';
import type { Permission } from '@/Pipeline/Throttle/Value/Permission';
import { Postponement } from '@/Pipeline/Throttle/Postponement/Value/Postponement';
import { Refusal } from '@/Pipeline/Throttle/Value/Refusal';
import { Verdict } from '@/Pipeline/Throttle/Value/Verdict';

/** PermissionAssertion - asserts the verdict of a permission and hands it back narrowed. */
export class PermissionAssertion {
    public static assertGranted(permission: Permission): Grant {
        if (permission.verdict !== Verdict.Granted) {
            throw new PipelineException(`expected a granted permission, got ${permission.verdict}`);
        }

        return permission;
    }

    public static assertRefused(permission: Permission): Refusal {
        if (permission.verdict !== Verdict.Refused) {
            throw new PipelineException(`expected a refused permission, got ${permission.verdict}`);
        }

        return permission;
    }

    public static assertWaiting(permission: Permission): Postponement {
        if (permission.verdict !== Verdict.Waiting) {
            throw new PipelineException(`expected a waiting permission, got ${permission.verdict}`);
        }

        return permission;
    }
}
