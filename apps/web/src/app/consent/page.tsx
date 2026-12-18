import { AuthShell } from "@/components/auth-shell";
import { ConsentForm } from "@/components/consent-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Authorize access", robots: { index: false, follow: false } };

export default async function ConsentPage({
  searchParams,
}: {
  searchParams: Promise<{ client_id?: string; scope?: string; redirect_uri?: string }>;
}) {
  const { client_id, scope, redirect_uri } = await searchParams;
  return (
    <AuthShell
      title="Authorize access"
      description="An application is asking to use your account."
      footer="You can revoke access later."
    >
      <ConsentForm
        clientId={client_id ?? ""}
        scopes={(scope ?? "").split(" ").filter(Boolean)}
        redirectUri={redirect_uri ?? ""}
      />
    </AuthShell>
  );
}
