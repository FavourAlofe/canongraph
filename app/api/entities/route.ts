import { listEntities } from "@/lib/db";
import { ENTITY_TYPES, type EntityType } from "@/lib/types";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const projectId = Number(searchParams.get("projectId"));
  const typeParam = searchParams.get("type") as EntityType | null;
  const type = typeParam && ENTITY_TYPES.includes(typeParam) ? typeParam : undefined;
  return Response.json({
    entities: projectId ? listEntities([projectId], type) : [],
  });
}
