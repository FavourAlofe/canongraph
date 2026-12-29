"use client";

import { useProjects } from "./ProjectProvider";

/** Shows which project you are in and what it contains. */
export function CanonShelf() {
  const { projects, selected, select } = useProjects();
  if (!projects) return null;
  if (!selected) {
    return (
      <p className="mb-6 text-sm text-[var(--muted)]">
        No scripts loaded yet. Upload a draft or load the sample pilot.
      </p>
    );
  }

  return (
    <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-3">
      <label className="flex items-center gap-2 text-xs uppercase tracking-[0.18em] text-[var(--muted)]">
        Project
        <select
          value={selected.id}
          onChange={(event) => select(Number(event.target.value))}
          className="max-w-60 rounded-full border border-[var(--line)] bg-[var(--panel)] px-3 py-1.5 text-sm normal-case tracking-normal text-[var(--foreground)]"
        >
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </select>
      </label>
      {selected.docs.length === 0 && (
        <span className="text-sm text-[var(--muted)]">No scripts in this project yet.</span>
      )}
      <ul className="flex flex-wrap gap-2">
        {selected.docs
          .filter((doc) => doc.is_latest)
          .map((doc) => (
            <li
              key={doc.id}
              className="rounded-full border border-[var(--line)] px-3 py-1 text-xs"
            >
              <span className="text-[var(--amber)]">{doc.episode_label}</span>
              {doc.draft > 1 && (
                <span className="ml-2 text-[var(--muted)]">draft {doc.draft}</span>
              )}
            </li>
          ))}
      </ul>
      {selected.universe && (
        <span className="text-xs text-[var(--muted)]">Universe: {selected.universe}</span>
      )}
    </div>
  );
}
