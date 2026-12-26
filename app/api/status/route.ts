import { hasAiKey } from "@/lib/ai";
import { getStats, listDocuments } from "@/lib/db";

export const runtime = "nodejs";

export async function GET() {
  const stats = getStats();
  return Response.json({
    documents: stats.documents,
    scenes: stats.scenes,
    entities: stats.entities,
    edges: stats.edges,
    hasAiKey: hasAiKey(),
    docs: listDocuments().map((doc) => ({
      id: doc.id,
      title: doc.title,
      filename: doc.filename,
      episode_label: doc.episode_label,
      kind: doc.kind,
      created_at: doc.created_at,
    })),
  });
}
