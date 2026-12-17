import Link from "next/link";
import { getEnv } from "@agilesaas/config";
import { AuthForm } from "@/components/auth-form";
import { AuthShell } from "@/components/auth-shell";
import { configuredSocialProviders } from "@/lib/social";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sign up", robots: { index: false, follow: false } };

export default function SignUpPage() {
  return (
    <AuthShell
      title="Create your account"
      description="Start in a minute."
      footer={
        <>
          Already registered?{" "}
          <Link href="/sign-in" className="underline">
            Sign in
          </Link>
        </>
      }
    >
      <AuthForm mode="sign-up" socialProviders={configuredSocialProviders(getEnv())} />
    </AuthShell>
  );
}
