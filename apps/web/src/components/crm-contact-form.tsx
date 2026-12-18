"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button, Input, Label } from "@agilesaas/ui";

export function CrmContactForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const form = e.currentTarget;
    const data = new FormData(form);
    const email = String(data.get("email") ?? "").trim();
    const res = await fetch("/api/crm/contacts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: String(data.get("name")), ...(email ? { email } : {}) }),
    });
    if (!res.ok) return setError("Could not add the contact.");
    form.reset();
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="flex max-w-xl items-end gap-2">
      <div className="flex-1 space-y-2">
        <Label htmlFor="contact-name">Name</Label>
        <Input id="contact-name" name="name" required maxLength={200} />
      </div>
      <div className="flex-1 space-y-2">
        <Label htmlFor="contact-email">Email</Label>
        <Input id="contact-email" name="email" type="email" />
      </div>
      <Button type="submit">Add contact</Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}
