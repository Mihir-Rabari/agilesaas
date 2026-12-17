import { Chat } from "@/components/chat";

export const metadata = { title: "AI chat" };

export default function ChatPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">AI chat</h1>
      <Chat />
    </div>
  );
}
