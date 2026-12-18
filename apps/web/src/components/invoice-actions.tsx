"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@agilesaas/ui";

const NEXT: Record<string, { to: string; label: string }[]> = {
  draft: [
    { to: "issued", label: "Issue" },
    { to: "void", label: "Void" },
  ],
  issued: [
    { to: "paid", label: "Mark paid" },
    { to: "void", label: "Void" },
  ],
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

  const actions = NEXT[status] ?? [];
  return (
    <div className="flex items-center gap-2">
      {actions.map((a) => (
        <Button key={a.to} type="button" size="sm" variant="outline" onClick={() => move(a.to)}>
          {a.label}
        </Button>
      ))}
      {error && (
        <span role="alert" className="text-sm text-destructive">
          {error}
        </span>
      )}
    </div>
  );
}
