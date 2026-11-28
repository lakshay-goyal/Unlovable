/** The 501 message a controller stub answers with until its owning spec lands. */
export function notImplementedMessage(route: string, ownerSpec: string): string {
  return `${route} is not implemented yet. It is built by ${ownerSpec} of feature 001-architecture-revamp.`;
}
