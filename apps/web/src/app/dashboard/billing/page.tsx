import { featureFlags, getEnv } from "@agilesaas/config";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@agilesaas/ui";
import { CheckoutButton } from "@/components/checkout-button";
import { formatPrice, plans } from "@/lib/marketing";

export const dynamic = "force-dynamic";
export const metadata = { title: "Billing" };

export default function BillingPage() {
  const enabled = featureFlags(getEnv()).payments;
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Billing</h1>
      {!enabled && (
        <p className="text-sm text-muted-foreground">
          Payments are disabled. Set FEATURE_PAYMENTS=true and the Razorpay keys to enable checkout.
        </p>
      )}
      <div className="grid gap-4 md:grid-cols-3">
        {plans.map((p) => (
          <Card key={p.id}>
            <CardHeader>
              <CardTitle>{p.name}</CardTitle>
              <CardDescription>{p.description}</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-bold">{formatPrice(p)}</p>
            </CardContent>
            <CardFooter className="flex-col items-stretch">
              {enabled ? <CheckoutButton planId={p.id} label={`Pay for ${p.name}`} /> : null}
            </CardFooter>
          </Card>
        ))}
      </div>
    </div>
  );
}
