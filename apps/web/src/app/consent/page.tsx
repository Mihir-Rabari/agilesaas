import { AuthShell } from "@/components/auth-shell";
import { ConsentForm } from "@/components/consent-form";
import { resolveConsentRequest } from "@/lib/consent";
import { getDb } from "@/lib/server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Authorize access", robots: { index: false, follow: false } };

export default async function ConsentPage({
  searchParams,
}: {
  searchParams: Promise<{ client_id?: string; scope?: string; redirect_uri?: string }>;
}) {
  const query = await searchParams;
  const request = await resolveConsentRequest(getDb().db, query);
  return (
    <AuthShell
      title="Authorize access"
      description="An application is asking to use your account."
      footer="You can revoke access later."
    >
      {request.ok ? (
        <ConsentForm
          clientId={request.clientId}
          clientName={request.name}
          scopes={request.scopes}
          redirectUri={query.redirect_uri ?? ""}
        />
      ) : (
        <p role="alert" className="text-sm text-destructive">
          {request.reason} Close this page and start again from the application.
        </p>
      )}
    </AuthShell>
  );
}
