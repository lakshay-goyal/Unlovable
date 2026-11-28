// Built by spec 09 of feature 001-architecture-revamp. Until then the presence role logs and idles.
import { logPlanProcess } from '@repo/config/plans';

export async function startPreviewKeepAliveLoop(): Promise<void> {
  logPlanProcess('info', 'codegen.preview.keepalive.not_implemented_yet', { ownerSpec: 'spec 09' });
}

export async function stopPreviewKeepAliveLoop(): Promise<void> {}
