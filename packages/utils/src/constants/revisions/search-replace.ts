// Limits for the SEARCH/REPLACE edit engine (spec 04).
// Fuzzy matching compares every window of lines with Levenshtein distance,
// which gets slow on big inputs, so it only runs inside these bounds.
// Outside them a block simply fails and the worker falls back to a rewrite.

/** Files longer than this many lines skip fuzzy matching. */
export const FUZZY_MATCH_MAXIMUM_FILE_LINES = 3_000;

/** SEARCH texts longer than this many lines skip fuzzy matching. */
export const FUZZY_MATCH_MAXIMUM_SEARCH_LINES = 120;

/** The best fuzzy window must beat the second best by at least this similarity. */
export const FUZZY_MATCH_MINIMUM_LEAD = 0.02;

/**
 * Total Levenshtein cells one fuzzy search may compute before it gives up as
 * not found. Keeps a large non-matching SEARCH from blocking the event loop
 * (and with it lease and lock renewals): 100M cells take roughly 0.3-0.5 s,
 * where an unbounded scan of a 1,500-line file took over a minute.
 */
export const FUZZY_MATCH_MAXIMUM_DISTANCE_CELLS = 100_000_000;
