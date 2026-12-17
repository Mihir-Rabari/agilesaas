/** Convert a decimal amount to integer minor units (paise/cents) to avoid float drift. */
export function toMinor(amount: number): number {
  return Math.round(amount * 100);
}

export function fromMinor(minor: number): string {
  return (minor / 100).toFixed(2);
}
