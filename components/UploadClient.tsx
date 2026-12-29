"use client";

import { FormEvent, useState } from "react";
import { FileUp, LoaderCircle, Trash2 } from "lucide-react";
import type { DocumentSummary, ProjectWithDocs } from "@/lib/types";
import { useProjects } from "./ProjectProvider";

export function UploadClient() {
  const { projects, selected, select, refresh } = useProjects();
  // Null means "whatever project is open", until the writer types a name.
  const [typedProject, setTypedProject] = useState<string | null>(null);
  const [episodeLabel, setEpisodeLabel] = useState("S01E01");
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [progressLabel, setProgressLabel] = useState("Ingest document");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const projectName = typedProject ?? selected?.name ?? "";
  const target = projects?.find(
    (project) => project.name.toLowerCase() === projectName.trim().toLowerCase(),
  );
  const drafts =
    target?.docs.filter(
      (doc) => doc.episode_label.toLowerCase() === episodeLabel.trim().toLowerCase(),
    ).length ?? 0;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setProgressLabel("Saving and splitting scenes…");
    setError(null);
    setMessage(null);
    try {
      const form = new FormData();
      form.set("projectName", projectName);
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
        projectId?: number;
        result?: {
          title: string;
          episodeLabel: string;
          draft: number;
          warning?: string;
        };
      }) => {
        if (event.type === "progress") {
          if (event.phase === "saved") {
            setProgressLabel(
              `Saved ${event.sceneCount ?? 0} scenes. Reading continuity notes…`,
            );
            await refresh();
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
          const saved = `Saved ${event.result.title} (${event.result.episodeLabel}, draft ${event.result.draft})`;
          setMessage(
            event.result.warning
              ? `${saved}. ${event.result.warning}`
              : `${saved} and added it to the canon.`,
          );
          setText("");
          setFile(null);
          setTitle("");
          await refresh();
          if (event.projectId) select(event.projectId);
          setTypedProject(null);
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
        throw new Error(
          "The upload finished saving, but the page lost the final confirmation. Check the document list below.",
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
      await refresh();
    } finally {
      setLoading(false);
      setProgressLabel("Ingest document");
    }
  }

  return (
    <div>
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
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="text-sm">
            <span className="text-[var(--muted)]">Project (show or film)</span>
            <input
              value={projectName}
              onChange={(event) => setTypedProject(event.target.value)}
              required
              list="project-names"
              className="mt-1 w-full rounded-xl border border-[var(--line)] bg-[#100e0b] px-3 py-2 outline-none focus:border-[var(--amber-dim)]"
              placeholder="The Last Signal"
            />
            <datalist id="project-names">
              {projects?.map((project) => <option key={project.id} value={project.name} />)}
            </datalist>
          </label>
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
              placeholder="Pilot"
            />
          </label>
        </div>
        {projectName.trim() && (
          <p className="text-sm text-[var(--muted)]">
            {!target
              ? `This will start a new project called “${projectName.trim()}”.`
              : drafts > 0
                ? `${target.name} already has ${episodeLabel.trim()}. This will be saved as a newer draft, and answers will use it by default.`
                : `This will be added to ${target.name}.`}
          </p>
        )}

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

      <section className="mt-10">
        <h2 className="font-serif text-2xl">Your projects</h2>
        {projects?.length === 0 && (
          <p className="mt-3 text-sm text-[var(--muted)]">No projects yet.</p>
        )}
        <div className="mt-3 grid grid-cols-1 gap-4">
          {projects?.map((project) => (
            <ProjectCard key={project.id} project={project} onError={setError} />
          ))}
        </div>
      </section>
    </div>
  );
}

function ProjectCard({
  project,
  onError,
}: {
  project: ProjectWithDocs;
  onError: (message: string) => void;
}) {
  const { refresh } = useProjects();
  const [universe, setUniverse] = useState(project.universe ?? "");
  const changed = universe.trim() !== (project.universe ?? "");

  async function send(url: string, init: RequestInit) {
    try {
      const res = await fetch(url, init);
      if (!res.ok) throw new Error((await res.json()).error);
      await refresh();
    } catch (err) {
      onError(err instanceof Error && err.message ? err.message : "That change failed.");
    }
  }

  function removeDoc(doc: DocumentSummary) {
    const name = `${doc.title} (${doc.episode_label}, draft ${doc.draft})`;
    if (!confirm(`Permanently delete ${name} and everything read from it?`)) return;
    void send(`/api/documents/${doc.id}`, { method: "DELETE" });
  }

  function removeProject() {
    const count = `${project.docs.length} script${project.docs.length === 1 ? "" : "s"}`;
    if (!confirm(`Permanently delete ${project.name} and its ${count}?`)) return;
    void send(`/api/projects/${project.id}`, { method: "DELETE" });
  }

  function saveUniverse(event: FormEvent) {
    event.preventDefault();
    void send(`/api/projects/${project.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ universe }),
    });
  }

  return (
    <article className="rounded-2xl border border-[var(--line)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-serif text-xl">{project.name}</h3>
        <button
          type="button"
          onClick={removeProject}
          className="text-xs text-[var(--muted)] hover:text-red-300"
        >
          Delete project
        </button>
      </div>
      <form onSubmit={saveUniverse} className="mt-2 flex flex-wrap items-center gap-2 text-sm">
        <label className="flex items-center gap-2 text-[var(--muted)]">
          Shared universe (optional)
          <input
            value={universe}
            onChange={(event) => setUniverse(event.target.value)}
            maxLength={120}
            placeholder="Same name links projects"
            className="min-w-0 flex-1 rounded-lg border border-[var(--line)] bg-[#100e0b] px-2 py-1 text-[var(--foreground)] outline-none focus:border-[var(--amber-dim)]"
          />
        </label>
        {changed && (
          <button type="submit" className="text-[var(--amber)]">
            Save
          </button>
        )}
      </form>
      <ul className="mt-3 divide-y divide-[var(--line)] border-t border-[var(--line)]">
        {project.docs.map((doc) => (
          <li key={doc.id} className="flex items-center gap-3 py-2 text-sm">
            <span className="text-[var(--amber)]">{doc.episode_label}</span>
            <span className="min-w-0 flex-1 truncate">{doc.title}</span>
            <span className="text-xs text-[var(--muted)]">
              draft {doc.draft}
              {doc.is_latest ? "" : " (older)"}
            </span>
            <button
              type="button"
              onClick={() => removeDoc(doc)}
              aria-label={`Delete ${doc.title} ${doc.episode_label} draft ${doc.draft}`}
              className="text-[var(--muted)] hover:text-red-300"
            >
              <Trash2 size={15} />
            </button>
          </li>
        ))}
      </ul>
    </article>
  );
}
