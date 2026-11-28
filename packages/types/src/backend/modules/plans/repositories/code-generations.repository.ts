/** One row of the plans-history list: ids and flags only, never the XML or jsonb bodies. */
export type CodeGenerationHistoryRow = {
  id: string;
  planId: string;
  status: string;
  artifactS3Key: string | null;
  projectId: string | null;
  hasArtifactXml: boolean;
  hasFiles: boolean;
};
