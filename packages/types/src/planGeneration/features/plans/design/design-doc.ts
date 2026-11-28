import type { QueryMeaning, TechStack, PlanMode, RetrievedComponent } from '../../../../index';

export type DesignInput = {
  meaning: QueryMeaning;
  techStack: TechStack;
  mode: PlanMode;
  components: RetrievedComponent[];
};
