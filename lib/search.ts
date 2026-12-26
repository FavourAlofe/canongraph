import { embedQuery } from "./ai";
import {
  listEntities,
  listEdgesForEntities,
  listScenes,
  searchEdgesByKeyword,
  searchScenesFts,
  type EdgeWithEntity,
} from "./db";
import type { EntityRow, SceneRow, SourceCard } from "./types";

export type Retrieval = {
  entities: EntityRow[];
  edges: EdgeWithEntity[];
  scenes: SceneRow[];
  sources: SourceCard[];
};

export async function retrieveEvidence(question: string): Promise<Retrieval> {
  const entities = detectEntities(question, listEntities());
  let edges = listEdgesForEntities(entities.map((entity) => entity.id));
  if (edges.length === 0) {
    edges = searchEdgesByKeyword(question, 16);
  }

  const ftsScenes = searchScenesFts(question, 8);
  const vectorScenes = await searchScenesByVector(question, 8);
  const scenes = mergeScenes(ftsScenes, vectorScenes, 6);

  const sources = scenesToSources(scenes, edges);
  return { entities, edges, scenes, sources };
}

export function detectEntities(question: string, entities: EntityRow[]): EntityRow[] {
  const haystack = question.toLowerCase();
  return entities.filter((entity) => {
    const name = entity.name.toLowerCase();
    if (name.length < 2) return false;
    if (haystack.includes(name)) return true;
    const parts = name.split(/\s+/).filter((part) => part.length > 2);
    return parts.some((part) => haystack.includes(part));
  });
}

async function searchScenesByVector(
  question: string,
  limit: number,
): Promise<SceneRow[]> {
  const queryVec = await embedQuery(question);
  if (!queryVec) return [];
  const scored = listScenes()
    .map((scene) => {
      if (!scene.embedding_json) return null;
      try {
        const embedding = JSON.parse(scene.embedding_json) as number[];
        return { scene, score: cosine(queryVec, embedding) };
      } catch {
        return null;
      }
    })
    .filter((item): item is { scene: SceneRow; score: number } => item !== null)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
  return scored.map((item) => item.scene);
}

function mergeScenes(a: SceneRow[], b: SceneRow[], limit: number): SceneRow[] {
  const scores = new Map<number, { scene: SceneRow; score: number }>();
  const add = (scenes: SceneRow[]) => {
    scenes.forEach((scene, index) => {
      const current = scores.get(scene.id);
      const rankScore = 1 / (index + 1);
      if (current) current.score += rankScore;
      else scores.set(scene.id, { scene, score: rankScore });
    });
  };
  add(a);
  add(b);
  return [...scores.values()]
    .sort((x, y) => y.score - x.score)
    .slice(0, limit)
    .map((item) => item.scene);
}

function scenesToSources(scenes: SceneRow[], edges: EdgeWithEntity[]): SourceCard[] {
  const cards = new Map<string, SourceCard>();
  for (const scene of scenes) {
    cards.set(cardKey(scene.episode_label, scene.scene_number), {
      episode_label: scene.episode_label,
      scene_number: scene.scene_number,
      heading: scene.heading,
      snippet: scene.content.slice(0, 280),
      scene_id: scene.id,
    });
  }
  for (const edge of edges) {
    const key = cardKey(edge.episode_label, edge.scene_number);
    if (cards.has(key)) continue;
    cards.set(key, {
      episode_label: edge.episode_label,
      scene_number: edge.scene_number,
      heading: `${edge.entity_name} ${edge.relation}`,
      snippet: edge.quote || edge.target_text,
      scene_id: edge.scene_id ?? 0,
    });
  }
  return [...cards.values()];
}

function cardKey(episode: string, scene: number) {
  return `${episode}::${scene}`;
}

function cosine(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < n; i += 1) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom === 0 ? 0 : dot / denom;
}

export function formatCitation(episode: string, scene: number): string {
  return `[${episode} / Scene ${scene}]`;
}
