import { createHash } from "node:crypto";
import { AdminAuthError } from "./errors.ts";
import { isSupportedScryptHash } from "./password.ts";

export type AdminAuthConfig=Readonly<{email:string;passwordHash:string;sessionSecret:string;subject:string}>;
export const ADMIN_SESSION_MS=8*60*60*1000;
export const adminCookieName=()=>process.env.NODE_ENV==="production"?"__Host-threadform-admin":"threadform-admin-session";

export function readAdminAuthConfig(env:Record<string,string|undefined>=process.env):AdminAuthConfig{
  if(env.ADMIN_AUTH!=="enabled")throw new AdminAuthError("ADMIN_DISABLED","Admin access is unavailable.",503);
  const email=env.ADMIN_BOOTSTRAP_EMAIL?.trim().toLowerCase();
  const passwordHash=env.ADMIN_BOOTSTRAP_PASSWORD_HASH?.trim();
  const sessionSecret=env.ADMIN_SESSION_SECRET?.trim();
  if(!email||email.length>254||!email.includes("@")||!passwordHash||!isSupportedScryptHash(passwordHash)||!sessionSecret||sessionSecret.length<32)throw new AdminAuthError("ADMIN_CONFIGURATION_INVALID","Admin access is temporarily unavailable.",503);
  return Object.freeze({email,passwordHash,sessionSecret,subject:createHash("sha256").update(email).digest("hex")});
}
