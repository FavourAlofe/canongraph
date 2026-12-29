"use client";

import { useEffect, useMemo, useState } from "react";
import type { EntityRow, EntityType } from "@/lib/types";
import { ENTITY_TYPES } from "@/lib/types";
import { CanonShelf } from "./CanonShelf";
import { useProjects } from "./ProjectProvider";

type TimelineEdge = {
  id: number;
  entity_name: string;
  relation: string;
  target_text: string;
  episode_label: string;
  scene_number: number;
  quote: string | null;
};

const FILTERS: Array<EntityType | "ALL"> = ["ALL", ...ENTITY_TYPES];

export function ExplorerClient() {
  const { selected: project } = useProjects();
  // The key clears the open card when you switch projects.
  return (
    <div>
      <CanonShelf />
      <ProjectExplorer key={project?.id ?? 0} projectId={project?.id ?? null} />
    </div>
  );
}

function ProjectExplorer({ projectId }: { projectId: number | null }) {
  const [entities, setEntities] = useState<EntityRow[]>([]);
  const [filter, setFilter] = useState<EntityType | "ALL">("ALL");
  const [selected, setSelected] = useState<EntityRow | null>(null);
  const [timeline, setTimeline] = useState<TimelineEdge[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!projectId) return;
    fetch(`/api/entities?projectId=${projectId}`)
      .then((res) => res.json())
      .then((data) => setEntities(data.entities ?? []))
      .catch(() => setError("Could not load entities."));
  }, [projectId]);

  const visible = useMemo(
    () =>
      filter === "ALL"
        ? entities
        : entities.filter((entity) => entity.type === filter),
    [entities, filter],
  );

  async function openEntity(entity: EntityRow) {
    setSelected(entity);
    const res = await fetch(`/api/entities/${entity.id}`);
    const data = await res.json();
    setTimeline(data.timeline ?? []);
  }

  return (
    <div>
      <h1 className="font-serif text-4xl tracking-tight">Canon explorer</h1>
      <p className="mt-2 max-w-2xl text-[var(--muted)]">
        Browse characters, wardrobe, locations, and world atmosphere. Open any
        card for its chronological continuity timeline.
      </p>

      <div className="mt-6 flex flex-wrap gap-2">
        {FILTERS.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setFilter(item)}
            className={`rounded-full px-3 py-1 text-xs uppercase tracking-wide ${
              filter === item
                ? "bg-[var(--amber)] text-[#1a140c]"
                : "border border-[var(--line)] text-[var(--muted)]"
            }`}
          >
            {item}
          </button>
        ))}
      </div>

      {error && <p className="mt-4 text-sm text-red-300">{error}</p>}

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="grid content-start gap-3 sm:grid-cols-2">
          {visible.length === 0 && (
            <p className="text-sm text-[var(--muted)]">
              No entities yet. Upload a script or load the sample pilot.
            </p>
          )}
          {visible.map((entity) => (
            <button
              key={entity.id}
              type="button"
              onClick={() => void openEntity(entity)}
              className={`rounded-2xl border px-4 py-4 text-left ${
                selected?.id === entity.id
                  ? "border-[var(--amber)] bg-[#1c1812]"
                  : "border-[var(--line)] bg-[var(--panel)]"
              }`}
            >
              <p className="text-xs uppercase tracking-[0.16em] text-[var(--amber)]">
                {entity.type}
              </p>
              <p className="mt-2 font-serif text-xl">{entity.name}</p>
            </button>
          ))}
        </div>

        <aside className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5">
          {!selected && (
            <p className="text-sm text-[var(--muted)]">
              Select an entity to see its continuity timeline.
            </p>
          )}
          {selected && (
            <>
              <p className="text-xs uppercase tracking-[0.16em] text-[var(--amber)]">
                {selected.type}
              </p>
              <h2 className="mt-1 font-serif text-2xl">{selected.name}</h2>
              <ol className="mt-4 space-y-3">
                {timeline.length === 0 && (
                  <li className="text-sm text-[var(--muted)]">No facts recorded.</li>
                )}
                {timeline.map((edge) => (
                  <li
                    key={edge.id}
                    className="rounded-xl border border-[var(--line)] px-3 py-3"
                  >
                    <p className="text-xs text-[var(--amber)]">
                      [{edge.episode_label} • {edge.scene_number === 0 ? "Opening" : `Sc ${edge.scene_number}`}]{" "}
                      {edge.entity_name !== selected.name && `${edge.entity_name} `}
                      {edge.relation.replace("_", " ")}
                    </p>
                    <p className="mt-1 text-sm">{edge.target_text}</p>
                    {edge.quote && (
                      <p className="mt-1 text-xs italic text-[var(--muted)]">
                        “{edge.quote}”
                      </p>
                    )}
                  </li>
                ))}
              </ol>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
