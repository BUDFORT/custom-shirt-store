export class AdminAuthError extends Error {
  readonly code:string;readonly status:number;
  constructor(code:string,message:string,status:number){super(message);this.name="AdminAuthError";this.code=code;this.status=status;}
}

export function sanitizedAdminError(error:unknown){
  if(error instanceof AdminAuthError)return error;
  return new AdminAuthError("ADMIN_UNAVAILABLE","Admin access is temporarily unavailable.",503);
}
