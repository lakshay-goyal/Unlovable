import type { RetrievedComponent } from '../../../../index';

/** Live callbacks so the worker can stream design progress to the client. */
export type DesignPlanCallbacks = {
  onComponentsRetrieved?: (components: RetrievedComponent[]) => void | Promise<void>;
  onDesignDocDelta?: (delta: string) => void | Promise<void>;
};
