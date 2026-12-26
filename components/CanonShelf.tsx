"use client";

import { useEffect, useState } from "react";

type Doc = {
  id: number;
  title: string;
  episode_label: string;
};

export function CanonShelf({ refreshKey = 0 }: { refreshKey?: number }) {
  const [docs, setDocs] = useState<Doc[] | null>(null);

  useEffect(() => {
    fetch("/api/status")
      .then((res) => res.json())
      .then((data) => setDocs(data.docs ?? []))
      .catch(() => setDocs([]));
  }, [refreshKey]);

  if (!docs) return null;

  if (docs.length === 0) {
    return (
      <p className="mb-6 text-sm text-[var(--muted)]">
        No scripts loaded yet. Upload a draft or load the sample pilot.
      </p>
    );
  }

  return (
    <div className="mb-6">
      <p className="text-xs uppercase tracking-[0.18em] text-[var(--muted)]">
        Currently in this canon
      </p>
      <ul className="mt-2 flex flex-wrap gap-2">
        {docs.map((doc) => (
          <li
            key={doc.id}
            className="rounded-full border border-[var(--line)] px-3 py-1 text-xs text-[var(--foreground)]"
          >
            {doc.title}
            <span className="ml-2 text-[var(--amber)]">{doc.episode_label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
