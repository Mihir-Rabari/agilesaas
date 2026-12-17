import { MessagePage } from "@/components/message-page";

export const metadata = { title: "Two-factor required" };

export default function MfaRequired() {
  return (
    <MessagePage title="Two-factor authentication required">
      Admin access requires two-factor authentication. Enable it on your account (FEATURE_MFA=true),
      then sign in again.
    </MessagePage>
  );
}
