"use client";

import { FormEvent, useState } from "react";
import { LoaderCircle, Sparkles } from "lucide-react";
import type { AskResponse, SourceCard } from "@/lib/types";
import { CanonShelf } from "./CanonShelf";

const PROMPTS = [
  "What was Mara wearing last episode?",
  "What is the atmosphere of the population after the blackout?",
  "Does Mara still have the brass compass in episode 2?",
];

export function QaClient() {
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AskResponse | null>(null);
  const [activeSource, setActiveSource] = useState<SourceCard | null>(null);
  const [seedMessage, setSeedMessage] = useState<string | null>(null);
  const [statusKey, setStatusKey] = useState(0);

  async function ask(nextQuestion: string) {
    setLoading(true);
    setError(null);
    setActiveSource(null);
    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: nextQuestion }),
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
          : "Loaded the sample sci-fi pilot: Episodes 1 and 2.",
      );
      setStatusKey((key) => key + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load sample.");
    } finally {
      setSeeding(false);
    }
  }

  return (
    <div>
      <CanonShelf refreshKey={statusKey} />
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
        </div>
        <button
          type="button"
          onClick={() => void loadSample()}
          disabled={seeding}
          className="inline-flex items-center justify-center gap-2 rounded-full bg-[var(--amber)] px-4 py-2 text-sm font-medium text-[#1a140c] disabled:opacity-60"
        >
          {seeding ? <LoaderCircle className="animate-spin" size={16} /> : <Sparkles size={16} />}
          Load Sample Sci-Fi Pilot
        </button>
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
          placeholder="What was Mara wearing last episode?"
          className="mt-2 w-full resize-none bg-transparent text-lg outline-none placeholder:text-[#6f6456]"
        />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {PROMPTS.map((prompt) => (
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
          </article>
          <aside className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5">
            <p className="text-xs uppercase tracking-[0.18em] text-[var(--muted)]">
              Sources
            </p>
            <div className="mt-3 flex flex-col gap-2">
              {result.sources.length === 0 && (
                <p className="text-sm text-[var(--muted)]">No source cards.</p>
              )}
              {result.sources.map((source) => (
                <button
                  key={`${source.episode_label}-${source.scene_number}-${source.scene_id}`}
                  type="button"
                  onClick={() => setActiveSource(source)}
                  className="rounded-xl border border-[var(--line)] px-3 py-2 text-left hover:border-[var(--amber-dim)]"
                >
                  <span className="text-sm text-[var(--amber)]">
                    [{source.episode_label} • Sc {source.scene_number}]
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
