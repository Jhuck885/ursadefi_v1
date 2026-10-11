/** Refused saves are logged with the status code only (never the body or wallet), so they show in runtime logs. */
export const LOGGED_REFUSALS = new Set([401, 403, 422]);
export function logRefusal(method: string, status: number): void {
  if (LOGGED_REFUSALS.has(status)) console.warn(`[profile] ${method} refused: ${status}`);
}
