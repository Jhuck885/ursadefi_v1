/**
 * Invoice ids. Server rows must be INV-<ms>-<12 hex> (the server only accepts INV-…).
 * PREVIEW-<ms> ids are for the form's print preview only and are never stored.
 */
export const SERVER_INVOICE_ID = /^INV-[A-Za-z0-9-]{6,80}$/;

/** New invoice id: INV-<ms>-<12 hex>. The random suffix stops ids being enumerated from a timestamp. */
export function newInvoiceId(now: number = Date.now()): string {
  return 'INV-' + now + '-' + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
}

export const isServerInvoiceId = (id: unknown): id is string => typeof id === 'string' && SERVER_INVOICE_ID.test(id);
export const isPreviewId = (id: unknown): boolean => typeof id === 'string' && id.startsWith('PREVIEW-');

/** The id to send when saving a local invoice: keep a valid one, otherwise mint a new one. */
export function idForServerSave(id: unknown, now?: number): string {
  return isServerInvoiceId(id) ? id : newInvoiceId(now);
}

/**
 * After a local invoice reached the account: drop the old local entry (and any preview copies)
 * and store the server row's id, pay_token and destination_tag on the local copy.
 */
export function replaceLocalInvoice<T extends { id: string }>(
  list: T[],
  oldId: string,
  server: { id: string; pay_token?: string | null; destination_tag?: number | null; status?: string | null; receiver?: string | null },
): T[] {
  const old = list.find((i) => i.id === oldId);
  const rest = list.filter((i) => i.id !== oldId && i.id !== server.id && !isPreviewId(i.id));
  if (!old) return rest;
  const merged = {
    ...old,
    id: server.id,
    ...(server.pay_token !== undefined ? { pay_token: server.pay_token } : {}),
    ...(server.destination_tag !== undefined ? { destination_tag: server.destination_tag } : {}),
    ...(server.status ? { status: server.status } : {}),
    ...(server.receiver ? { receiver: server.receiver } : {}),
    local_only: false,
  } as T;
  return [merged, ...rest];
}

/** Drop preview entries from a stored invoice list (they should never have been saved). */
export const withoutPreviews = <T extends { id: string }>(list: T[]): T[] => list.filter((i) => !isPreviewId(i?.id));
