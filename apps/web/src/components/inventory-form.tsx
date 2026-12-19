"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button, Input, Label } from "@agilesaas/ui";

async function post(path: string, body: unknown): Promise<boolean> {
  const res = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return res.ok;
}

/** Adds or renames an SKU. */
export function InventoryForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const form = e.currentTarget;
    const data = new FormData(form);
    const ok = await post("/api/erp/inventory", {
      sku: String(data.get("sku")),
      name: String(data.get("name")),
    });
    if (!ok) return setError("Could not save the item.");
    form.reset();
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="flex max-w-xl items-end gap-2">
      <div className="flex-1 space-y-2">
        <Label htmlFor="inv-sku">SKU</Label>
        <Input id="inv-sku" name="sku" required maxLength={100} />
      </div>
      <div className="flex-1 space-y-2">
        <Label htmlFor="inv-name">Name</Label>
        <Input id="inv-name" name="name" required maxLength={200} />
      </div>
      <Button type="submit">Save item</Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}

/** Adds or removes stock for one SKU. */
export function InventoryAdjust({ sku }: { sku: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  async function adjust(delta: number) {
    setError(null);
    if (!(await post("/api/erp/inventory/adjust", { sku, delta }))) {
      return setError("Could not adjust stock.");
    }
    router.refresh();
  }

  return (
    <div className="flex items-center gap-2">
      <Button type="button" size="sm" variant="outline" onClick={() => adjust(-1)}>
        -1
      </Button>
      <Button type="button" size="sm" variant="outline" onClick={() => adjust(1)}>
        +1
      </Button>
      <Button type="button" size="sm" variant="outline" onClick={() => adjust(10)}>
        +10
      </Button>
      {error && (
        <span role="alert" className="text-sm text-destructive">
          {error}
        </span>
      )}
    </div>
  );
}
