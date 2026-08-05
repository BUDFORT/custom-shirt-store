import type { CartValidationErrorCode } from "./types";

export class CartValidationError extends Error {
  readonly code: CartValidationErrorCode;
  readonly status: number;
  readonly maximumQuantity?: number;
  constructor(code: CartValidationErrorCode, message: string, status: number, maximumQuantity?: number) { super(message); this.code=code; this.status=status; this.maximumQuantity=maximumQuantity; }
}

export function sanitizedError(error: unknown) {
  if (error instanceof CartValidationError) return error;
  console.error("Cart validation database operation failed.", error);
  return new CartValidationError("VALIDATION_UNAVAILABLE", "We couldn’t verify availability. Please try again.", 503);
}
