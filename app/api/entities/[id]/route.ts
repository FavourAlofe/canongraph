import { getEntity, listEdgesForEntity } from "@/lib/db";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const entityId = Number(id);
  if (!Number.isFinite(entityId)) {
    return Response.json({ error: "Invalid entity id." }, { status: 400 });
  }
  const entity = getEntity(entityId);
  if (!entity) {
    return Response.json({ error: "Entity not found." }, { status: 404 });
  }
  return Response.json({
    entity,
    timeline: listEdgesForEntity(entity, {
      projectIds: [entity.project_id],
      allDrafts: false,
    }),
  });
}
