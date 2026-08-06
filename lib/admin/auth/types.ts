export type AdminRole = "ADMIN";
export type AdminPrincipal = Readonly<{subject:string;role:AdminRole;sessionId:string;expiresAt:string;csrfToken:string}>;

export interface AdminSessionStore {
  create(input:{tokenDigest:string;adminSubject:string;expiresAt:Date}):Promise<{id:string;expiresAt:Date}>;
  findActive(tokenDigest:string,now:Date):Promise<{id:string;adminSubject:string;role:AdminRole;expiresAt:Date}|null>;
  revoke(tokenDigest:string,now:Date):Promise<void>;
}
