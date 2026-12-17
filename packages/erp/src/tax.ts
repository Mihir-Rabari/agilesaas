import { z } from "zod";
import { fromMinor, toMinor } from "./money";

export const taxableLine = z.object({
  description: z.string().min(1).max(500),
  quantity: z.number().positive(),
  unitPrice: z.number().nonnegative(),
  /** Tax rate in percent for this line, for example 18 for 18 percent. */
  taxRate: z.number().min(0).max(100).default(0),
});
export type TaxableLine = z.input<typeof taxableLine>;

export interface TaxedLine {
  description: string;
  quantity: number;
  unitPrice: number;
  taxRate: number;
  /** All amounts are integer minor units. */
  netMinor: number;
  taxMinor: number;
  grossMinor: number;
}

export interface TaxResult {
  lines: TaxedLine[];
  subtotalMinor: number;
  taxMinor: number;
  totalMinor: number;
  /** Tax grouped by rate, for invoice summaries. */
  byRate: { rate: number; netMinor: number; taxMinor: number }[];
}

/**
 * Line-level tax. With `pricesIncludeTax` false the unit price is net and tax is added.
 * With true the unit price is gross and the tax portion is extracted. Tax is rounded per
 * line (half away from zero) so printed lines always add up to the printed totals.
 */
export function calculateTax(
  input: TaxableLine[],
  opts: { pricesIncludeTax?: boolean } = {},
): TaxResult {
  const inclusive = opts.pricesIncludeTax ?? false;
  const lines: TaxedLine[] = input.map((raw) => {
    const l = taxableLine.parse(raw);
    const amountMinor = Math.round(l.quantity * toMinor(l.unitPrice));
    let netMinor: number;
    let taxMinor: number;
    if (inclusive) {
      taxMinor = Math.round((amountMinor * l.taxRate) / (100 + l.taxRate));
      netMinor = amountMinor - taxMinor;
    } else {
      netMinor = amountMinor;
      taxMinor = Math.round((amountMinor * l.taxRate) / 100);
    }
    return { ...l, netMinor, taxMinor, grossMinor: netMinor + taxMinor };
  });

  const groups = new Map<number, { rate: number; netMinor: number; taxMinor: number }>();
  for (const l of lines) {
    const g = groups.get(l.taxRate) ?? { rate: l.taxRate, netMinor: 0, taxMinor: 0 };
    g.netMinor += l.netMinor;
    g.taxMinor += l.taxMinor;
    groups.set(l.taxRate, g);
  }
  const subtotalMinor = lines.reduce((s, l) => s + l.netMinor, 0);
  const taxMinor = lines.reduce((s, l) => s + l.taxMinor, 0);
  return {
    lines,
    subtotalMinor,
    taxMinor,
    totalMinor: subtotalMinor + taxMinor,
    byRate: [...groups.values()].sort((a, b) => a.rate - b.rate),
  };
}

export function formatMinor(minor: number): string {
  return fromMinor(minor);
}
