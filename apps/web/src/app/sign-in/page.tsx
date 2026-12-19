import Link from "next/link";
import { getEnv } from "@agilesaas/config";
import { AuthForm } from "@/components/auth-form";
import { AuthShell } from "@/components/auth-shell";
import { configuredSocialProviders } from "@/lib/social";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sign in", robots: { index: false, follow: false } };

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  return (
    <AuthShell
      title="Sign in"
      description="Welcome back."
      footer={
        <>
          No account?{" "}
          <Link href="/sign-up" className="underline">
            Sign up
          </Link>
        </>
      }
    >
      <AuthForm mode="sign-in" next={next} socialProviders={configuredSocialProviders(getEnv())} />
    </AuthShell>
  );
}
