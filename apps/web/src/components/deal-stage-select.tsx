"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function DealStageSelect({
  id,
  stage,
  stages,
}: {
  id: string;
  stage: string;
  stages: readonly string[];
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  async function onChange(next: string) {
    setError(null);
    const res = await fetch(`/api/crm/deals/${id}/stage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ stage: next }),
    });
    if (!res.ok) return setError("Could not move the deal.");
    router.refresh();
  }

  return (
    <div className="flex items-center gap-2">
      <select
        aria-label="Deal stage"
        className="rounded border bg-background px-2 py-1 text-sm"
        value={stage}
        onChange={(e) => void onChange(e.target.value)}
      >
        {stages.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </select>
      {error && (
        <span role="alert" className="text-sm text-destructive">
          {error}
        </span>
      )}
    </div>
  );
}
