import { ChatWorkspace } from "@/components/chat/workspace";

export const metadata = { title: "Ask · Cited" };

export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ChatWorkspace key={id} conversationId={id} />;
}
