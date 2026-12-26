import { listEntities } from "@/lib/db";
import { ENTITY_TYPES, type EntityType } from "@/lib/types";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const typeParam = searchParams.get("type");
  const type =
    typeParam && ENTITY_TYPES.includes(typeParam as EntityType)
      ? (typeParam as EntityType)
      : undefined;
  return Response.json({ entities: listEntities(type) });
}
