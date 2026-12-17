import Link from "next/link";
import { MessagePage } from "@/components/message-page";

export const metadata = { title: "Two-factor required" };

export default function MfaRequired() {
  return (
    <MessagePage title="Two-factor authentication required">
      Admin access requires two-factor authentication.{" "}
      <Link href="/security/mfa" className="underline">
        Set up an authenticator app
      </Link>
      , then sign in again.
    </MessagePage>
  );
}
