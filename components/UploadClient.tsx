"use client";

import { FormEvent, useEffect, useState } from "react";
import { FileUp, LoaderCircle } from "lucide-react";
import { CanonShelf } from "./CanonShelf";

type Doc = {
  id: number;
  title: string;
  episode_label: string;
  kind: string;
  filename: string | null;
};

export function UploadClient() {
  const [episodeLabel, setEpisodeLabel] = useState("S01E01");
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [progressLabel, setProgressLabel] = useState("Ingest document");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [statusKey, setStatusKey] = useState(0);

  async function refresh() {
    const res = await fetch("/api/status");
    const data = await res.json();
    setDocs(data.docs ?? []);
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setProgressLabel("Saving and splitting scenes…");
    setError(null);
    setMessage(null);
    try {
      const form = new FormData();
      form.set("episodeLabel", episodeLabel);
      form.set("title", title);
      form.set("text", text);
      if (file) form.set("file", file);
      const res = await fetch("/api/ingest", { method: "POST", body: form });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Upload failed.");
      }
      if (!res.body) throw new Error("Upload failed.");

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let finished = false;

      const handleEvent = async (event: {
        type?: string;
        phase?: string;
        title?: string;
        episodeLabel?: string;
        sceneCount?: number;
        completedScenes?: number;
        error?: string;
        result?: {
          title: string;
          episodeLabel: string;
          warning?: string;
        };
      }) => {
        if (event.type === "progress") {
          if (event.phase === "saved") {
            setProgressLabel(
              `Saved ${event.sceneCount ?? 0} scenes. Reading continuity notes…`,
            );
            await refresh();
            setStatusKey((key) => key + 1);
          } else if (event.phase === "extracting") {
            setProgressLabel(
              `Reading scene ${event.completedScenes ?? 0} of ${event.sceneCount ?? 0}…`,
            );
          } else if (event.phase === "embedding") {
            setProgressLabel("Indexing scenes for search…");
          }
        }
        if (event.type === "error") {
          throw new Error(event.error || "Upload failed.");
        }
        if (event.type === "done" && event.result) {
          finished = true;
          setMessage(
            event.result.warning
              ? `Saved ${event.result.title} (${event.result.episodeLabel}). ${event.result.warning}`
              : `Saved ${event.result.title} (${event.result.episodeLabel}) and added it to the canon.`,
          );
          setText("");
          setFile(null);
          await refresh();
          setStatusKey((key) => key + 1);
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          await handleEvent(JSON.parse(line));
        }
      }
      if (buffer.trim()) await handleEvent(JSON.parse(buffer));
      if (!finished) {
        await refresh();
        setStatusKey((key) => key + 1);
        throw new Error(
          "The upload finished saving, but the page lost the final confirmation. Check the document list below.",
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
      await refresh();
      setStatusKey((key) => key + 1);
    } finally {
      setLoading(false);
      setProgressLabel("Ingest document");
    }
  }

  return (
    <div>
      <CanonShelf refreshKey={statusKey} />
      <h1 className="font-serif text-4xl tracking-tight">Upload scripts & canons</h1>
      <p className="mt-2 max-w-2xl text-[var(--muted)]">
        Fountain, TXT, or Markdown files, plus raw paste. Scripts split on INT. /
        EXT. headings; canons split on ## headings. Longer scripts can take a few
        minutes while each scene is read.
      </p>

      <form
        onSubmit={(event) => void onSubmit(event)}
        className="mt-8 grid gap-4 rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="text-sm">
            <span className="text-[var(--muted)]">Episode / Doc label</span>
            <input
              value={episodeLabel}
              onChange={(event) => setEpisodeLabel(event.target.value)}
              required
              className="mt-1 w-full rounded-xl border border-[var(--line)] bg-[#100e0b] px-3 py-2 outline-none focus:border-[var(--amber-dim)]"
              placeholder="S01E01"
            />
          </label>
          <label className="text-sm">
            <span className="text-[var(--muted)]">Title (optional)</span>
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              className="mt-1 w-full rounded-xl border border-[var(--line)] bg-[#100e0b] px-3 py-2 outline-none focus:border-[var(--amber-dim)]"
              placeholder="The Last Signal"
            />
          </label>
        </div>

        <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[var(--line)] px-4 py-8 text-center hover:border-[var(--amber-dim)]">
          <FileUp className="text-[var(--amber)]" />
          <span className="mt-2 text-sm">
            {file ? file.name : "Drop or choose a .fountain, .txt, or .md file"}
          </span>
          <input
            type="file"
            accept=".fountain,.txt,.md,text/plain,text/markdown"
            className="hidden"
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          />
        </label>

        <label className="text-sm">
          <span className="text-[var(--muted)]">Or paste text</span>
          <textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            rows={10}
            className="mt-1 w-full rounded-xl border border-[var(--line)] bg-[#100e0b] px-3 py-2 font-mono text-sm outline-none focus:border-[var(--amber-dim)]"
            placeholder="INT. LAB - NIGHT"
          />
        </label>

        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 rounded-full bg-[var(--amber)] px-4 py-2 text-sm font-medium text-[#1a140c] disabled:opacity-60"
        >
          {loading && <LoaderCircle className="animate-spin" size={16} />}
          {loading ? progressLabel : "Ingest document"}
        </button>
      </form>

      {error && (
        <p className="mt-4 rounded-xl border border-red-900/60 bg-red-950/30 px-4 py-3 text-sm text-red-200">
          {error}
        </p>
      )}
      {message && (
        <p className="mt-4 rounded-xl border border-[var(--line)] bg-[var(--panel)] px-4 py-3 text-sm text-[var(--muted)]">
          {message}
        </p>
      )}

      <section className="mt-8">
        <h2 className="font-serif text-2xl">Uploaded documents</h2>
        <ul className="mt-3 divide-y divide-[var(--line)] rounded-2xl border border-[var(--line)]">
          {docs.length === 0 && (
            <li className="px-4 py-4 text-sm text-[var(--muted)]">
              No documents yet.
            </li>
          )}
          {docs.map((doc) => (
            <li key={doc.id} className="flex items-center justify-between px-4 py-3 text-sm">
              <span>
                {doc.title}
                <span className="ml-2 text-[var(--muted)]">{doc.filename}</span>
              </span>
              <span className="text-[var(--amber)]">
                {doc.episode_label} · {doc.kind}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
