import { MessagePage } from "@/components/message-page";

export const metadata = { title: "Access denied" };

export default function AccessDenied() {
  return (
    <MessagePage title="Access denied">
      Your account does not have admin access. Ask an administrator to add your email to
      ADMIN_EMAILS.
    </MessagePage>
  );
}
