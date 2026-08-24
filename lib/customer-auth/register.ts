import "server-only";
import { prisma } from "../prisma.ts";
import { CustomerAuthError } from "./errors.ts";
import { enforceCustomerAuthRateLimit } from "./rate-limit.ts";
import { hashCustomerPassword,isValidCustomerEmail,normalizeCustomerEmail } from "./password.ts";

export async function registerCustomer(input:{email:string;password:string;name?:string},request:Request){
  const email=normalizeCustomerEmail(input.email);
  enforceCustomerAuthRateLimit("register",request,email);
  if(!isValidCustomerEmail(email))throw new CustomerAuthError("INVALID_EMAIL","Enter a valid email address.",400);
  if(input.password.length<8||input.password.length>256)throw new CustomerAuthError("WEAK_PASSWORD","Choose a password with at least 8 characters.",400);
  const existingUser=await prisma.user.findUnique({where:{email},include:{password:true}});
  if(existingUser?.password)throw new CustomerAuthError("ACCOUNT_EXISTS","An account with that email already exists.",409);
  const passwordHash=await hashCustomerPassword(input.password);
  return prisma.$transaction(async(tx)=>{
    const customer=existingUser?.customerId?await tx.customer.findUnique({where:{id:existingUser.customerId}}):await tx.customer.findUnique({where:{email}});
    const resolvedCustomer=customer??await tx.customer.create({data:{email,firstName:input.name?.trim()||null}});
    const user=existingUser??await tx.user.create({data:{email,name:input.name?.trim()||null,customerId:resolvedCustomer.id,emailVerified:new Date()}});
    if(existingUser&&existingUser.customerId!==resolvedCustomer.id)await tx.user.update({where:{id:user.id},data:{customerId:resolvedCustomer.id,name:input.name?.trim()||existingUser.name||null,emailVerified:new Date()}});
    await tx.passwordCredential.upsert({where:{userId:user.id},create:{userId:user.id,passwordHash},update:{passwordHash}});
    return {userId:user.id,customerId:resolvedCustomer.id,email:resolvedCustomer.email,name:user.name??resolvedCustomer.firstName??null};
  });
}
