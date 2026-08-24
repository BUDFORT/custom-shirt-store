export const customerCookieName=()=>process.env.NODE_ENV==="production"?"__Secure-threadform-customer":"threadform-customer-session";
export function customerAuthEnabled(){return process.env.CUSTOMER_AUTH==="enabled";}
export function authUrl(){return process.env.AUTH_URL?.trim();}
export function customerAuthSecret(){
  const secret=process.env.AUTH_SECRET?.trim();
  if(secret&&secret.length>=32)return secret;
  if(process.env.NODE_ENV==="production")throw new Error("AUTH_SECRET is required for customer authentication in production.");
  return "threadform-dev-customer-auth-secret-threadform-dev-customer-auth-secret";
}
