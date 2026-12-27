export type ApiErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  /** A participant still has the temporary password they were sent. */
  | "PASSWORD_CHANGE_REQUIRED"
  | "NOT_FOUND"
  | "VALIDATION"
  | "DUPLICATE"
  | "OUT_OF_STOCK"
  | "LIMIT_REACHED"
  /** The endpoint does not exist on the server yet. */
  | "NOT_IMPLEMENTED"
  /** The server answered with something other than the agreed shape. */
  | "CONTRACT"
  | "NETWORK"
  | "SERVER";

export class ApiError extends Error {
  constructor(
    readonly code: ApiErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export const messageOf = (error: unknown) => (error instanceof ApiError ? error.message : "Something went wrong. Try again.");
