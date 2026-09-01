import { createHash } from "node:crypto";
import { AdminAuthError } from "./errors.ts";
import { isSupportedScryptHash } from "./password.ts";

export type AdminAuthConfig=Readonly<{email:string;passwordHash:string;sessionSecret:string;subject:string}>;
export const ADMIN_SESSION_MS=8*60*60*1000;
export const adminCookieName=()=>process.env.NODE_ENV==="production"?"__Host-threadform-admin":"threadform-admin-session";

export function readAdminAuthConfig(env:Record<string,string|undefined>=process.env):AdminAuthConfig{
  if(env.ADMIN_AUTH!=="enabled")throw new AdminAuthError("ADMIN_DISABLED","Admin access is unavailable.",503);
  const email=env.ADMIN_BOOTSTRAP_EMAIL?.trim().toLowerCase();
  const encodedHash=env.ADMIN_BOOTSTRAP_PASSWORD_HASH_BASE64?.trim();
  const passwordHash=encodedHash?Buffer.from(encodedHash,"base64").toString("utf8"):env.ADMIN_BOOTSTRAP_PASSWORD_HASH?.trim();
  const sessionSecret=env.ADMIN_SESSION_SECRET?.trim();
  const emailValid=Boolean(email&&email.length<=254&&email.includes("@"));const hashValid=Boolean(passwordHash&&isSupportedScryptHash(passwordHash));const secretValid=Boolean(sessionSecret&&sessionSecret.length>=32);
  if(!emailValid||!hashValid||!secretValid)throw new AdminAuthError("ADMIN_CONFIGURATION_INVALID","Admin access is temporarily unavailable.",503);
  return Object.freeze({email:email!,passwordHash:passwordHash!,sessionSecret:sessionSecret!,subject:createHash("sha256").update(email!).digest("hex")});
}
