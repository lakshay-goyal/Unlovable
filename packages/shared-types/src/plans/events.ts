import type { QueryValidationResult, QueryMeaning } from './analysis.js';
import type {
  GeneratedPlanSection,
  RetrievedComponent,
  DesignDocument,
  GeneratedPlan,
} from './generated-plan.js';

export type PlanStreamEvent =
  | {
      type: 'queued';
      jobId: string;
      planId: string;
      message: string;
      createdAt: string;
    }
  | {
      type: 'claimed';
      jobId: string;
      planId: string;
      workerId: string;
      message: string;
      createdAt: string;
    }
  | {
      type: 'query_validation';
      jobId: string;
      planId: string;
      workerId: string;
      validation: QueryValidationResult;
      createdAt: string;
    }
  | {
      type: 'query_meaning';
      jobId: string;
      planId: string;
      workerId: string;
      meaning: QueryMeaning;
      createdAt: string;
    }
  | {
      type: 'query_meaning_delta';
      jobId: string;
      planId: string;
      workerId: string;
      delta: string;
      createdAt: string;
    }
  | {
      type: 'components_retrieved';
      jobId: string;
      planId: string;
      workerId: string;
      components: RetrievedComponent[];
      createdAt: string;
    }
  | {
      type: 'design_doc_delta';
      jobId: string;
      planId: string;
      workerId: string;
      delta: string;
      createdAt: string;
    }
  | {
      type: 'design_doc';
      jobId: string;
      planId: string;
      workerId: string;
      design: DesignDocument;
      createdAt: string;
    }
  | {
      type: 'chunk';
      jobId: string;
      planId: string;
      workerId: string;
      chunkIndex: number;
      content: GeneratedPlanSection;
      createdAt: string;
    }
  | {
      type: 'completed';
      jobId: string;
      planId: string;
      workerId: string;
      plan: GeneratedPlan;
      createdAt: string;
    }
  | {
      type: 'error';
      jobId: string;
      planId: string;
      workerId?: string;
      message: string;
      createdAt: string;
    }
  | {
      type: 'heartbeat';
      jobId: string;
      planId: string;
      createdAt: string;
    };

export type PlanStreamTokenPayload = {
  jobId: string;
  planId: string;
  userId: string;
  expiresAt: string;
  nonce: string;
  /** Token kind; optional only so tokens minted before it existed verify until they expire. */
  typ?: 'plan_stream';
};
