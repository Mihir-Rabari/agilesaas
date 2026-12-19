"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button, Input } from "@agilesaas/ui";

const NEXT: Record<string, { to: string; label: string }[]> = {
  draft: [
    { to: "issued", label: "Issue" },
    { to: "void", label: "Void" },
  ],
  issued: [
    { to: "paid", label: "Mark paid" },
    { to: "void", label: "Void" },
  ],
  // Voiding is not offered once a payment exists.
  partially_paid: [{ to: "paid", label: "Pay remaining" }],
};

export function InvoiceActions({ id, status }: { id: string; status: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  async function move(to: string) {
    setError(null);
    const res = await fetch(`/api/erp/invoices/${id}/status`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: to }),
    });
    if (!res.ok) return setError("Could not update the invoice.");
    router.refresh();
  }

  async function pay(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const form = e.currentTarget;
    const amount = Number(new FormData(form).get("amount"));
    const res = await fetch(`/api/erp/invoices/${id}/payments`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ amount, method: "bank_transfer" }),
    });
    if (res.status === 422) return setError("Amount is more than the outstanding balance.");
    if (!res.ok) return setError("Could not record the payment.");
    form.reset();
    router.refresh();
  }

  const payable = status === "issued" || status === "partially_paid";
  const actions = NEXT[status] ?? [];
  return (
    <div className="flex items-center gap-2">
      {actions.map((a) => (
        <Button key={a.to} type="button" size="sm" variant="outline" onClick={() => move(a.to)}>
          {a.label}
        </Button>
      ))}
      {payable && (
        <form onSubmit={pay} className="flex items-center gap-2">
          <Input
            name="amount"
            type="number"
            min="0.01"
            step="0.01"
            required
            aria-label="Payment amount"
            className="w-28"
          />
          <Button type="submit" size="sm">
            Record payment
          </Button>
        </form>
      )}
      {error && (
        <span role="alert" className="text-sm text-destructive">
          {error}
        </span>
      )}
    </div>
  );
}
