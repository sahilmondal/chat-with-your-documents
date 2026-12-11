/** Extracts a human-readable message from Orval/ApiError failures. */
export function apiErrorMessage(error: unknown, fallback: string): string {
  if (typeof error === "object" && error !== null) {
    const shaped = error as { error?: { message?: unknown }; message?: unknown };
    if (typeof shaped.error?.message === "string" && shaped.error.message) {
      return shaped.error.message;
    }
    if (typeof shaped.message === "string" && shaped.message) {
      return shaped.message;
    }
  }
  return fallback;
}
