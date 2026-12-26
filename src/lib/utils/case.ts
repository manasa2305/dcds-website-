type Row = Record<string, unknown>;

/** Column names to field names: start_at to startAt. Only the outer level, because what is inside JSON is ours already. */
export const camel = (row: unknown): Row => Object.fromEntries(Object.entries(row as Row).map(([key, value]) => [key.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase()), value]));
/** Field names to column names. A field that wasn't sent stays unsent. */
export const snake = (row: object): Row => Object.fromEntries(Object.entries(row).filter(([, value]) => value !== undefined).map(([key, value]) => [key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`), value]));
