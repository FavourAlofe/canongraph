import { ingestDocument } from "@/lib/ingest";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(request: Request) {
  try {
    const contentType = request.headers.get("content-type") || "";
    let text = "";
    let episodeLabel = "";
    let filename: string | null = null;
    let title: string | null = null;

    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      episodeLabel = String(form.get("episodeLabel") || "");
      title = String(form.get("title") || "") || null;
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
        episodeLabel?: string;
        filename?: string;
        title?: string;
      };
      text = body.text ?? "";
      episodeLabel = body.episodeLabel ?? "";
      filename = body.filename ?? null;
      title = body.title ?? null;
    }

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const send = (payload: unknown) => {
          controller.enqueue(encoder.encode(`${JSON.stringify(payload)}\n`));
        };
        try {
          const result = await ingestDocument(
            { text, episodeLabel, filename, title },
            (progress) => send({ type: "progress", ...progress }),
          );
          send({ type: "done", result });
        } catch (error) {
          send({
            type: "error",
            error: error instanceof Error ? error.message : "Ingest failed.",
          });
        } finally {
          controller.close();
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
