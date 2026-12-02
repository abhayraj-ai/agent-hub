import { permanentRedirect } from "next/navigation";

export default async function CapabilityRedirect({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  permanentRedirect(`/agents/${encodeURIComponent(id)}`);
}
