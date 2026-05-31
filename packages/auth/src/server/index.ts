export { auth } from "./auth";
export type { AuthInstance, Session, User } from "./auth";

export async function getSessionFromHeaders(headers: Headers) {
  const { auth } = await import("./auth");

  return auth.api.getSession({ headers });
}
