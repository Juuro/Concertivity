/**
 * Turns a `datetime-local` value, which has no time zone, into an ISO string,
 * so a ban ends at the time picked and not at that time on the server's clock.
 */
export function toExpiryIso(value: string): string | undefined {
  return value ? new Date(value).toISOString() : undefined
}
