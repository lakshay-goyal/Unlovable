export interface PlaygroundPageProps {
  searchParams: Promise<{
    id?: string;
    jobId?: string;
    replay?: string;
    stack?: string;
  }>;
}
