import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { fromMinor } from "./money";
import type { TaxResult } from "./tax";

export interface InvoicePdfInput {
  number: string;
  currency: string;
  issuedAt?: Date | null;
  seller: { name: string; address?: string; taxId?: string };
  customer: { name: string; address?: string };
  tax: TaxResult;
}

// Standard PDF fonts only cover WinAnsi, so unsupported characters become "?".
function safe(text: string): string {
  return text.replace(/[^\x20-\x7E\xA0-\xFF]/g, "?");
}

/** Render an invoice to PDF bytes with pdf-lib (pure JS, no native or network dependencies). */
export async function renderInvoicePdf(input: InvoicePdfInput): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`Invoice ${input.number}`);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let page = doc.addPage([595, 842]);
  const left = 50;
  const right = 545;
  let y = 790;

  const text = (s: string, x: number, size = 10, f = font) =>
    page.drawText(safe(s), { x, y, size, font: f, color: rgb(0, 0, 0) });
  const rightText = (s: string, x: number, size = 10, f = font) =>
    page.drawText(safe(s), {
      x: x - f.widthOfTextAtSize(safe(s), size),
      y,
      size,
      font: f,
      color: rgb(0, 0, 0),
    });
  const money = (minor: number) => `${input.currency} ${fromMinor(minor)}`;

  text("INVOICE", left, 22, bold);
  rightText(input.number, right, 14, bold);
  y -= 22;
  if (input.issuedAt) rightText(`Issued ${input.issuedAt.toISOString().slice(0, 10)}`, right);
  text(input.seller.name, left, 11, bold);
  y -= 14;
  for (const l of [input.seller.address, input.seller.taxId && `Tax ID: ${input.seller.taxId}`]) {
    if (l) {
      text(l, left);
      y -= 13;
    }
  }
  y -= 10;
  text("Bill to", left, 9, bold);
  y -= 13;
  text(input.customer.name, left, 11);
  y -= 13;
  if (input.customer.address) {
    text(input.customer.address, left);
    y -= 13;
  }
  y -= 16;

  const cols = { qty: 330, rate: 385, tax: 440, amount: right };
  const header = () => {
    text("Description", left, 9, bold);
    rightText("Qty", cols.qty, 9, bold);
    rightText("Unit", cols.rate, 9, bold);
    rightText("Tax %", cols.tax, 9, bold);
    rightText("Amount", cols.amount, 9, bold);
    y -= 6;
    page.drawLine({
      start: { x: left, y },
      end: { x: right, y },
      thickness: 0.5,
      color: rgb(0.4, 0.4, 0.4),
    });
    y -= 14;
  };
  header();
  for (const l of input.tax.lines) {
    if (y < 120) {
      page = doc.addPage([595, 842]);
      y = 790;
      header();
    }
    text(l.description.slice(0, 55), left);
    rightText(String(l.quantity), cols.qty);
    rightText(l.unitPrice.toFixed(2), cols.rate);
    rightText(String(l.taxRate), cols.tax);
    rightText(fromMinor(l.netMinor), cols.amount);
    y -= 15;
  }

  y -= 10;
  const total = (label: string, value: string, f = font) => {
    if (y < 60) {
      page = doc.addPage([595, 842]);
      y = 790;
    }
    text(label, 380, 10, f);
    rightText(value, right, 10, f);
    y -= 15;
  };
  total("Subtotal", money(input.tax.subtotalMinor));
  for (const g of input.tax.byRate.filter((g) => g.rate > 0)) {
    total(`Tax ${g.rate}%`, money(g.taxMinor));
  }
  total("Total", money(input.tax.totalMinor), bold);

  return doc.save();
}
