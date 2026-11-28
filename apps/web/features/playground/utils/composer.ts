// Clears the composer only if it still holds the message that was sent, so
// text typed while the request was in flight is kept.
export function clearComposerIfUnchanged(current: string, submitted: string): string {
  return current.trim() === submitted ? '' : current;
}
