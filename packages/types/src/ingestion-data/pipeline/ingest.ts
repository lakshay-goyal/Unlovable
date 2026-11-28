export interface IngestOptions {
  /** Drop and recreate collections before upserting. */
  recreate?: boolean;
  /** Override the data directory (defaults to the package corpus). */
  dataDir?: string;
}
