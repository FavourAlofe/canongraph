"use client";

import { FormEvent, useState } from "react";
import { LoaderCircle, Sparkles, TriangleAlert } from "lucide-react";
import SAMPLE_PROMPTS from "@/lib/demo-prompts.json";
import type { AskResponse, SourceCard } from "@/lib/types";
import { CanonShelf } from "./CanonShelf";
import { useProjects } from "./ProjectProvider";

const GENERAL_PROMPTS = [
  "What was each main character wearing when last seen?",
  "Which props change hands, and who has them now?",
  "What changed between drafts?",
];

export function QaClient() {
  const { demo, projects, selected, select, refresh } = useProjects();
  const [includeUniverse, setIncludeUniverse] = useState(true);
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AskResponse | null>(null);
  const [activeSource, setActiveSource] = useState<SourceCard | null>(null);
  const [seedMessage, setSeedMessage] = useState<string | null>(null);

  const linked =
    selected?.universe && projects
      ? projects.filter(
          (project) =>
            project.id !== selected.id &&
            project.universe?.toLowerCase() === selected.universe?.toLowerCase(),
        )
      : [];
  const isSample =
    selected?.name.startsWith("The Last Signal") &&
    selected.docs.some((doc) => doc.episode_label === "S01E03");
  const prompts = demo || !selected || isSample ? SAMPLE_PROMPTS : GENERAL_PROMPTS;

  async function ask(nextQuestion: string) {
    if (!selected) {
      setError("Upload a script or load the sample first.");
      return;
    }
    setLoading(true);
    setError(null);
    setActiveSource(null);
    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: nextQuestion,
          projectId: selected.id,
          includeUniverse,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Question failed.");
      setResult(data as AskResponse);
    } catch (err) {
      setResult(null);
      setError(err instanceof Error ? err.message : "Question failed.");
    } finally {
      setLoading(false);
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!question.trim() || loading) return;
    void ask(question);
  }

  async function loadSample() {
    setSeeding(true);
    setSeedMessage(null);
    setError(null);
    try {
      const res = await fetch("/api/seed", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not load sample.");
      const warning = (data.results as { warning?: string }[]).find(
        (item) => item.warning,
      )?.warning;
      setSeedMessage(
        warning
          ? `Loaded the sample pilot. ${warning}`
          : "The sample show is ready: three episodes and an early draft. Your own projects are unchanged.",
      );
      await refresh();
      select(data.projectId);
      setResult(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load sample.");
    } finally {
      setSeeding(false);
    }
  }

  return (
    <div>
      <CanonShelf />
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs uppercase tracking-[0.22em] text-[var(--amber)]">
            Continuity desk
          </p>
          <h1 className="mt-2 font-serif text-4xl tracking-tight">
            Ask the canon
          </h1>
          <p className="mt-2 max-w-2xl text-[var(--muted)]">
            Continuity answers stay grounded in uploaded scripts and bibles, with
            Episode and Scene citations.
          </p>
          {demo && (
            <p className="mt-2 max-w-2xl text-sm text-[var(--amber)]">
              You&apos;re exploring The Last Signal, a short sample show with a few
              continuity errors planted in it. Uploads are off in this demo.
            </p>
          )}
        </div>
        {!demo && (
          <button
            type="button"
            onClick={() => void loadSample()}
            disabled={seeding}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-[var(--amber)] px-4 py-2 text-sm font-medium text-[#1a140c] disabled:opacity-60"
          >
            {seeding ? <LoaderCircle className="animate-spin" size={16} /> : <Sparkles size={16} />}
            Load Sample Show
          </button>
        )}
      </div>

      {seedMessage && (
        <p className="mb-4 rounded-xl border border-[var(--line)] bg-[var(--panel)] px-4 py-3 text-sm text-[var(--muted)]">
          {seedMessage}
        </p>
      )}

      <form onSubmit={onSubmit} className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4">
        <label className="text-xs uppercase tracking-[0.18em] text-[var(--muted)]">
          Continuity question
        </label>
        <textarea
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          rows={3}
          placeholder={prompts[0]}
          className="mt-2 w-full resize-none bg-transparent text-lg outline-none placeholder:text-[#6f6456]"
        />
        {linked.length > 0 && (
          <label className="mt-2 flex items-center gap-2 text-sm text-[var(--muted)]">
            <input
              type="checkbox"
              checked={includeUniverse}
              onChange={(event) => setIncludeUniverse(event.target.checked)}
              className="accent-[var(--amber)]"
            />
            Also check the rest of the {selected?.universe} universe (
            {linked.map((project) => project.name).join(", ")})
          </label>
        )}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {prompts.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => {
                  setQuestion(prompt);
                  void ask(prompt);
                }}
                className="rounded-full border border-[var(--line)] px-3 py-1 text-xs text-[var(--muted)] hover:border-[var(--amber-dim)] hover:text-[var(--foreground)]"
              >
                {prompt}
              </button>
            ))}
          </div>
          <button
            type="submit"
            disabled={loading}
            className="ml-auto rounded-full bg-[#efe6d6] px-4 py-2 text-sm font-medium text-[#1a140c] disabled:opacity-60"
          >
            {loading ? "Retrieving…" : "Ask"}
          </button>
        </div>
      </form>

      {error && (
        <p className="mt-4 rounded-xl border border-red-900/60 bg-red-950/30 px-4 py-3 text-sm text-red-200">
          {error}
        </p>
      )}

      {result && (
        <section className="mt-6 grid gap-4 lg:grid-cols-[1.4fr_0.8fr]">
          <article className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5">
            <p className="text-xs uppercase tracking-[0.18em] text-[var(--muted)]">
              Grounded answer
            </p>
            <p className="mt-3 whitespace-pre-wrap text-lg leading-8">{result.answer}</p>
            {result.issues.length > 0 && (
              <div className="mt-6 rounded-xl border border-[var(--amber-dim)] px-4 py-3">
                <p className="flex items-center gap-2 text-sm font-medium text-[var(--amber)]">
                  <TriangleAlert size={15} />
                  Possible continuity errors
                </p>
                <ul className="mt-2 space-y-2 text-sm leading-6">
                  {result.issues.map((item) => (
                    <li key={item.issue}>
                      {item.issue}{" "}
                      <span className="text-[var(--muted)]">
                        {item.citations
                          .filter((citation) => !item.issue.includes(citation))
                          .join(" ")}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <p className="mt-5 text-xs text-[var(--muted)]">
              Checked {result.projectNames.join(", ")} ·{" "}
              {result.comparedDrafts ? "all drafts" : "latest drafts only"}
            </p>
          </article>
          <aside className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5">
            <p className="text-xs uppercase tracking-[0.18em] text-[var(--muted)]">
              Sources
            </p>
            <div className="mt-3 flex flex-col gap-2">
              {result.sources.length === 0 && (
                <p className="text-sm text-[var(--muted)]">No sources cited.</p>
              )}
              {result.sources.map((source) => (
                <button
                  key={source.scene_id}
                  type="button"
                  onClick={() => setActiveSource(source)}
                  className="rounded-xl border border-[var(--line)] px-3 py-2 text-left hover:border-[var(--amber-dim)]"
                >
                  <span className="text-sm text-[var(--amber)]">
                    {source.citation}
                  </span>
                  <span className="mt-1 block text-xs text-[var(--muted)]">
                    {source.heading}
                  </span>
                </button>
              ))}
            </div>
            {activeSource && (
              <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-[var(--muted)]">
                {activeSource.snippet}
              </p>
            )}
          </aside>
        </section>
      )}
    </div>
  );
}
