"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button, Input, Label } from "@agilesaas/ui";

export function InvoiceForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const form = e.currentTarget;
    const data = new FormData(form);
    const res = await fetch("/api/erp/invoices", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        lineItems: [
          {
            description: String(data.get("description")),
            quantity: Number(data.get("quantity")),
            unitPrice: Number(data.get("unitPrice")),
            taxRate: Number(data.get("taxRate") || 0),
          },
        ],
      }),
    });
    if (!res.ok) return setError("Could not create the invoice.");
    form.reset();
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-wrap items-end gap-2">
      <div className="space-y-2">
        <Label htmlFor="inv-description">Description</Label>
        <Input id="inv-description" name="description" required maxLength={500} />
      </div>
      <div className="w-24 space-y-2">
        <Label htmlFor="inv-quantity">Quantity</Label>
        <Input id="inv-quantity" name="quantity" type="number" min="0.01" step="any" required />
      </div>
      <div className="w-28 space-y-2">
        <Label htmlFor="inv-price">Unit price</Label>
        <Input id="inv-price" name="unitPrice" type="number" min="0" step="0.01" required />
      </div>
      <div className="w-24 space-y-2">
        <Label htmlFor="inv-tax">Tax %</Label>
        <Input id="inv-tax" name="taxRate" type="number" min="0" max="100" step="any" />
      </div>
      <Button type="submit">Create invoice</Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}
