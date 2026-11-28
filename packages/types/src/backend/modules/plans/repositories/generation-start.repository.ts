export type ProjectHead = {
  id: string;
  headRevisionId: string | null;
  techStack: string;
  name: string;
};

export type BackfillClaimResult =
  | { status: 'claimed'; projectId: string; threadId: string; turnId: string }
  | { status: 'already_linked'; projectId: string };
