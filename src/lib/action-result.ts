// What every server action returns. Next.js hides the message of a thrown error
// in production, so an action never throws a reason: it returns it.

export type ActionFailure = {
  ok: false;
  /** Already in the reader's language. */
  message: string;
  code?: string;
  reasons?: string[];
};

export type ActionResult<T = void> = { ok: true; data: T } | ActionFailure;

/** A failure whose message is safe and useful to show as it is. */
export class ActionError extends Error {
  readonly code?: string;
  readonly reasons: string[];
  constructor(failure: ActionFailure) {
    super(failure.message);
    this.name = "ActionError";
    this.code = failure.code;
    this.reasons = failure.reasons ?? [];
  }
}

/** The action's data, or an ActionError that carries the reason. */
export function unwrap<T>(result: ActionResult<T>): T {
  if (result.ok) return result.data;
  throw new ActionError(result);
}

/** The text for an error toast: the reason if there is one, else `fallback`. */
export function errorText(err: unknown, fallback: string) {
  return err instanceof ActionError ? err.message : fallback;
}
