export type BlockReaderState = 'outside' | 'in_search' | 'in_replace';

// One `<edit>` element as written, before its op is checked.
export type RawEdit = { path: string | null; operation: string; content: string };
