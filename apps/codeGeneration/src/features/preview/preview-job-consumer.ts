// Built by spec 08 of feature 001-architecture-revamp. Until then the preview role logs and idles.
import { logPlanProcess } from '@repo/config/plans';

export async function startPreviewJobConsumer(): Promise<void> {
  logPlanProcess('info', 'codegen.preview.consumer.not_implemented_yet', { ownerSpec: 'spec 08' });
}

export async function stopPreviewJobConsumer(): Promise<void> {}
