import { blockInDemo } from "@/lib/demo";
import { deleteProject, getProject, setProjectUniverse } from "@/lib/db";

export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  const blocked = blockInDemo();
  if (blocked) return blocked;

  const id = Number((await context.params).id);
  if (!getProject(id)) {
    return Response.json({ error: "Project not found." }, { status: 404 });
  }
  const body = (await request.json()) as { universe?: string | null };
  setProjectUniverse(id, body.universe ? String(body.universe).slice(0, 120) : null);
  return Response.json({ project: getProject(id) });
}

export async function DELETE(_request: Request, context: Context) {
  const blocked = blockInDemo();
  if (blocked) return blocked;

  const id = Number((await context.params).id);
  if (!getProject(id)) {
    return Response.json({ error: "Project not found." }, { status: 404 });
  }
  deleteProject(id);
  return Response.json({ deleted: true });
}
