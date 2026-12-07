import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

export const ADMIN_COOKIE = "kolao_admin_session";
const SESSION_SECONDS = 60 * 60 * 12;

function signature(expiresAt: number) {
  const secret = process.env.SESSION_SECRET ?? "local-dev-session-secret-change-me-please";
  return createHmac("sha256", secret).update(`admin:${expiresAt}`).digest("base64url");
}

export function createAdminSession() {
  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  return { value: `${expiresAt}.${signature(expiresAt)}`, maxAge: SESSION_SECONDS };
}

export async function isAdminSessionValid() {
  const token = (await cookies()).get(ADMIN_COOKIE)?.value;
  if (!token) return false;
  const [expires, suppliedSignature] = token.split(".");
  const expiresAt = Number(expires);
  if (!Number.isFinite(expiresAt) || expiresAt <= Math.floor(Date.now() / 1000) || !suppliedSignature) return false;
  const expected = Buffer.from(signature(expiresAt));
  const supplied = Buffer.from(suppliedSignature);
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}
