import "server-only";
import { createHash,randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { ADMIN_SESSION_MS,readAdminAuthConfig } from "./config.ts";
import { createCsrfToken } from "./csrf.ts";
import type { AdminPrincipal,AdminSessionStore } from "./types.ts";

export const digestSessionToken=(token:string)=>createHash("sha256").update(token).digest("hex");
export const adminSessionStore:AdminSessionStore={
  async create(input){return prisma.adminSession.create({data:input,select:{id:true,expiresAt:true}});},
  async findActive(tokenDigest,now){return prisma.adminSession.findFirst({where:{tokenDigest,revokedAt:null,expiresAt:{gt:now}},select:{id:true,adminSubject:true,role:true,expiresAt:true}});},
  async revoke(tokenDigest,now){await prisma.adminSession.updateMany({where:{tokenDigest,revokedAt:null},data:{revokedAt:now}});},
};
export async function createAdminSession(store:AdminSessionStore=adminSessionStore,now=new Date()){
  const config=readAdminAuthConfig();const token=randomBytes(32).toString("base64url");const expiresAt=new Date(now.getTime()+ADMIN_SESSION_MS);
  const record=await store.create({tokenDigest:digestSessionToken(token),adminSubject:config.subject,expiresAt});
  return{token,sessionId:record.id,expiresAt:record.expiresAt};
}
export async function resolveAdminSession(token:string|undefined,store:AdminSessionStore=adminSessionStore,now=new Date()):Promise<AdminPrincipal|null>{
  if(!token||token.length>128)return null;const config=readAdminAuthConfig();const record=await store.findActive(digestSessionToken(token),now);
  if(!record||record.adminSubject!==config.subject||record.role!=="ADMIN")return null;
  return Object.freeze({subject:record.adminSubject,role:record.role,sessionId:record.id,expiresAt:record.expiresAt.toISOString(),csrfToken:createCsrfToken(token,config.sessionSecret)});
}
export async function revokeAdminSession(token:string|undefined,store:AdminSessionStore=adminSessionStore,now=new Date()){if(token&&token.length<=128)await store.revoke(digestSessionToken(token),now);}
