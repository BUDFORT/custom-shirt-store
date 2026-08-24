export class CustomerAuthError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(code: string, message: string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
    this.name = "CustomerAuthError";
  }
}

export function sanitizedCustomerAuthError(error: unknown) {
  if (error instanceof CustomerAuthError) return error;
  return new CustomerAuthError("AUTH_UNAVAILABLE", "Customer authentication is temporarily unavailable.", 503);
}
