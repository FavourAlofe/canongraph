"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { ProjectWithDocs } from "@/lib/types";

const STORAGE_KEY = "canongraph.project";

type ProjectState = {
  /** True on the public demo, where nothing can be changed. */
  demo: boolean;
  /** Null until the first load finishes. */
  projects: ProjectWithDocs[] | null;
  selected: ProjectWithDocs | null;
  select: (id: number) => void;
  refresh: () => Promise<void>;
};

const ProjectContext = createContext<ProjectState | null>(null);

export function useProjects(): ProjectState {
  const state = useContext(ProjectContext);
  if (!state) throw new Error("useProjects must be used inside ProjectProvider.");
  return state;
}

function readSavedId(): number | null {
  try {
    return Number(localStorage.getItem(STORAGE_KEY)) || null;
  } catch {
    return null;
  }
}

async function fetchProjects(): Promise<ProjectWithDocs[]> {
  const res = await fetch("/api/projects");
  if (!res.ok) throw new Error("Could not load projects.");
  return (await res.json()).projects;
}

export function ProjectProvider({
  demo,
  children,
}: {
  demo: boolean;
  children: ReactNode;
}) {
  const [projects, setProjects] = useState<ProjectWithDocs[] | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  useEffect(() => {
    fetchProjects()
      .then((list) => {
        setProjects(list);
        setSelectedId((current) => current ?? readSavedId());
      })
      .catch(() => setProjects([]));
  }, []);

  const refresh = useCallback(async () => {
    setProjects(await fetchProjects());
  }, []);

  const select = useCallback((id: number) => {
    setSelectedId(id);
    try {
      localStorage.setItem(STORAGE_KEY, String(id));
    } catch {
      // Private browsing can block storage; the choice still works for this visit.
    }
  }, []);

  const state = useMemo<ProjectState>(() => {
    const selected =
      projects?.find((project) => project.id === selectedId) ?? projects?.[0] ?? null;
    return { demo, projects, selected, select, refresh };
  }, [demo, projects, selectedId, select, refresh]);

  return <ProjectContext.Provider value={state}>{children}</ProjectContext.Provider>;
}
