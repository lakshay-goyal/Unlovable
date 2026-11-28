/**
 * Where each revision object lives in blob storage. Every revision gets its own
 * folder named after its id, so nothing is ever written over.
 */

export type RevisionKeyInput = { prefix: string; projectId: string; revisionId: string };
