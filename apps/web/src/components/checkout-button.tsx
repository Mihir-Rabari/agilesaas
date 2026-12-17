"use client";

import Script from "next/script";
import { useState } from "react";
import { Button } from "@agilesaas/ui";

interface RazorpayCheckout {
  open(): void;
}
declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayCheckout;
  }
}

export function CheckoutButton({ planId, label }: { planId: string; label: string }) {
  const [state, setState] = useState<"idle" | "busy" | "paid" | "error">("idle");

  async function pay() {
    setState("busy");
    try {
      const res = await fetch("/api/payments/order", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ planId }),
      });
      if (!res.ok || !window.Razorpay) throw new Error("order failed");
      const order = await res.json();
      const checkout = new window.Razorpay({
        key: order.keyId,
        order_id: order.orderId,
        amount: order.amountMinor,
        currency: order.currency,
        name: order.planName,
        handler: async (r: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          const v = await fetch("/api/payments/verify", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              orderId: r.razorpay_order_id,
              paymentId: r.razorpay_payment_id,
              signature: r.razorpay_signature,
            }),
          });
          setState(v.ok ? "paid" : "error");
        },
        modal: { ondismiss: () => setState("idle") },
      });
      checkout.open();
    } catch {
      setState("error");
    }
  }

  return (
    <>
      <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="lazyOnload" />
      <Button onClick={pay} disabled={state === "busy"} className="w-full">
        {state === "paid" ? "Payment received" : label}
      </Button>
      {state === "error" && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          Payment could not be completed.
        </p>
      )}
    </>
  );
}
