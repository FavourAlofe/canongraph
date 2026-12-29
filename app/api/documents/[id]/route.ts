import { blockInDemo } from "@/lib/demo";
import { deleteDocument } from "@/lib/db";

export const runtime = "nodejs";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const blocked = blockInDemo();
  if (blocked) return blocked;

  const { id } = await context.params;
  if (!deleteDocument(Number(id))) {
    return Response.json({ error: "Document not found." }, { status: 404 });
  }
  return Response.json({ deleted: true });
}
