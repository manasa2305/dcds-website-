/** Every failure the API can return, with its HTTP status. */
export const statusOf = {
  BAD_REQUEST: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  /** A participant still has the temporary password they were sent. */
  PASSWORD_CHANGE_REQUIRED: 403,
  NOT_FOUND: 404,
  DUPLICATE: 409,
  OUT_OF_STOCK: 409,
  LIMIT_REACHED: 409,
  VALIDATION_ERROR: 422,
  INTERNAL_ERROR: 500,
  NOT_IMPLEMENTED: 501,
  SERVICE_UNAVAILABLE: 503,
} as const;
export type ProblemCode = keyof typeof statusOf;
export type FieldProblem = { path: string; message: string };

/** A failure with words the organiser may see. Anything else that is thrown stays in the server's log. */
export class Problem extends Error {
  constructor(
    readonly code: ProblemCode,
    message: string,
    readonly fields?: FieldProblem[],
  ) {
    super(message);
    this.name = "Problem";
  }
}

type DatabaseError = { code?: string; message: string; hint?: string | null };

/** Our own database functions put the code in "hint". Everything else is translated without its wording. */
export function fromDatabase(error: DatabaseError): Error {
  if (error.code === "P0001" && error.hint && error.hint in statusOf) return new Problem(error.hint as ProblemCode, error.message);
  if (error.code === "42501") return new Problem("FORBIDDEN", "You don't have access to this.");
  if (error.code?.startsWith("PGRST30")) return new Problem("UNAUTHENTICATED", "Your session has ended. Sign in again.");
  if (error.code === "23505") return new Problem("DUPLICATE", "This conflicts with a record that already exists.");
  if (error.code === "23514" || error.code?.startsWith("22")) return new Problem("VALIDATION_ERROR", "Some of the details aren't valid. Check them and try again.");
  return new Error(`Database error ${error.code ?? "(none)"}: ${error.message}`);
}
