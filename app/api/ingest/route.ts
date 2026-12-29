import { blockInDemo } from "@/lib/demo";
import { findOrCreateProject } from "@/lib/db";
import { ingestDocument } from "@/lib/ingest";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(request: Request) {
  const blocked = blockInDemo();
  if (blocked) return blocked;

  try {
    const contentType = request.headers.get("content-type") || "";
    let text = "";
    let projectName = "";
    let episodeLabel = "";
    let filename: string | null = null;
    let title: string | null = null;

    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      episodeLabel = String(form.get("episodeLabel") || "");
      title = String(form.get("title") || "") || null;
      projectName = String(form.get("projectName") || "");
      const pasted = String(form.get("text") || "");
      const file = form.get("file");
      if (file instanceof File && file.size > 0) {
        filename = file.name;
        text = await file.text();
      } else {
        text = pasted;
      }
    } else {
      const body = (await request.json()) as {
        text?: string;
        projectName?: string;
        episodeLabel?: string;
        filename?: string;
        title?: string;
      };
      text = body.text ?? "";
      projectName = body.projectName ?? "";
      episodeLabel = body.episodeLabel ?? "";
      filename = body.filename ?? null;
      title = body.title ?? null;
    }

    if (!text.trim()) throw new Error("No script or canon text provided.");
    if (!episodeLabel.trim()) throw new Error("Episode / Doc label is required.");
    const projectId = findOrCreateProject(projectName).id;

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const send = (payload: unknown) => {
          // Closing the tab ends the stream, but the script should still finish saving.
          try {
            controller.enqueue(encoder.encode(`${JSON.stringify(payload)}\n`));
          } catch {}
        };
        try {
          const result = await ingestDocument(
            { projectId, text, episodeLabel, filename, title },
            (progress) => send({ type: "progress", ...progress }),
          );
          send({ type: "done", result, projectId });
        } catch (error) {
          send({
            type: "error",
            error: error instanceof Error ? error.message : "Ingest failed.",
          });
        } finally {
          try {
            controller.close();
          } catch {}
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
      },
    });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Ingest failed." },
      { status: 400 },
    );
  }
}
