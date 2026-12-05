/** Reads a numeric env value; a missing or blank value (`X=`) uses the default instead of 0. */
export function readNumberEnv(value: string | undefined, defaultValue: number): number {
  return value === undefined || value.trim() === '' ? defaultValue : Number(value);
}
