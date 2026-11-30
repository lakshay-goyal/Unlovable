let debugEventSequence = 0;

export function createDebugEventId(prefix: string) {
  debugEventSequence += 1;

  return `${prefix}-${debugEventSequence}`;
}

export function logCodegenClient(stage: string, fields: Record<string, unknown> = {}) {
  if (process.env.NODE_ENV === 'production') {
    return;
  }

  console.info('[codegen-playground]', {
    stage,
    timestamp: new Date().toISOString(),
    ...fields,
  });
}
