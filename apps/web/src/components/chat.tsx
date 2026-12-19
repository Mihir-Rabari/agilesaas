"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { useState, type FormEvent } from "react";
import { Button, Input } from "@agilesaas/ui";

export function Chat() {
  const [input, setInput] = useState("");
  const { messages, sendMessage, status, error } = useChat({
    transport: new DefaultChatTransport({ api: "/api/chat" }),
  });
  const busy = status === "streaming" || status === "submitted";

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = input.trim();
    if (!text || busy) return;
    void sendMessage({ text });
    setInput("");
  }

  return (
    <div className="flex h-[70vh] max-w-3xl flex-col">
      <div className="flex-1 space-y-4 overflow-y-auto rounded-md border p-4" aria-live="polite">
        {messages.length === 0 && (
          <p className="text-sm text-muted-foreground">Ask anything. Try: what time is it?</p>
        )}
        {messages.map((m) => (
          <div key={m.id} className={m.role === "user" ? "text-right" : ""}>
            <span className="mb-1 block text-xs uppercase text-muted-foreground">{m.role}</span>
            <p className="whitespace-pre-wrap">
              {m.parts.map((part) => (part.type === "text" ? part.text : "")).join("")}
            </p>
          </div>
        ))}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            The assistant is unavailable right now.
          </p>
        )}
      </div>
      <form onSubmit={handleSubmit} className="mt-4 flex gap-2">
        <Input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Message"
          aria-label="Message"
          maxLength={4000}
        />
        <Button type="submit" disabled={busy}>
          Send
        </Button>
      </form>
    </div>
  );
}
