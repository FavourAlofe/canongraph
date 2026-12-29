import { embedQuery } from "./ai";
import {
  byStoryOrder,
  listEdgesForEntity,
  listEntities,
  listScenes,
  searchEdges,
  searchScenesFts,
  type Scope,
} from "./db";
import { containsPhrase, detectEntities, keywords } from "./names";
import type { EdgeRow, SceneRow } from "./types";

const MAX_FACTS = 160;
const MAX_SCENES = 8;
const MAX_DRAFT_CHARS = 60_000;

export type Evidence = { edges: EdgeRow[]; scenes: SceneRow[] };

export async function retrieveEvidence(
  question: string,
  scope: Scope,
): Promise<Evidence> {
  const entities = detectEntities(question, listEntities(scope.projectIds));
  const facts = new Map<number, EdgeRow>();
  for (const entity of entities) {
    for (const edge of listEdgesForEntity(entity, scope)) facts.set(edge.id, edge);
  }
  for (const edge of searchEdges(question, scope)) facts.set(edge.id, edge);

  const byKeyword = searchScenesFts(question, scope, MAX_SCENES);
  const byMeaning = await searchScenesByVector(question, scope, MAX_SCENES);
  const scenes = new Map(
    [
      ...mergeScenes(byKeyword, byMeaning, MAX_SCENES),
      ...(scope.allDrafts ? changedScenes(question, scope) : []),
    ].map((scene) => [scene.id, scene]),
  );
  return {
    edges: pickFacts(question, [...facts.values()]),
    scenes: [...scenes.values()].sort(byStoryOrder),
  };
}

/** Scenes that are not word-for-word the same in every draft of their episode. */
function changedScenes(question: string, scope: Scope): SceneRow[] {
  const episodes = new Map<string, SceneRow[]>();
  for (const scene of listScenes(scope)) {
    const key = `${scene.project_id}|${scene.episode_label.toLowerCase()}`;
    episodes.set(key, [...(episodes.get(key) ?? []), scene]);
  }
  const redrafted = [...episodes.values()].filter(
    (scenes) => new Set(scenes.map((scene) => scene.draft)).size > 1,
  );
  const named = redrafted.filter((scenes) => namesEpisode(question, scenes[0].episode_label));

  const changed = (named.length > 0 ? named : redrafted).flatMap((scenes) => {
    const drafts = new Set(scenes.map((scene) => scene.draft)).size;
    const seenIn = new Map<string, Set<number>>();
    for (const scene of scenes) {
      seenIn.set(scene.content, (seenIn.get(scene.content) ?? new Set()).add(scene.draft));
    }
    return scenes.filter((scene) => seenIn.get(scene.content)?.size !== drafts);
  });

  // Newest drafts and earliest scenes first, so a cut-off keeps matching scenes together.
  let used = 0;
  return changed
    .sort((a, b) => a.scene_number - b.scene_number || b.draft - a.draft)
    .filter((scene) => (used += scene.content.length) <= MAX_DRAFT_CHARS);
}

/** "Episode 1" and "S01E01" both name the label S01E01. */
export function namesEpisode(question: string, label: string): boolean {
  if (containsPhrase(question, label)) return true;
  const asked = question.match(/\b(?:episode|ep)\.?\s*(\d+)/i);
  const own = label.match(/(?:episode|ep|e)\.?\s*(\d+)$/i);
  return Boolean(asked && own && Number(asked[1]) === Number(own[1]));
}

/** Keeps the most relevant facts when there are too many, in story order. */
function pickFacts(question: string, edges: EdgeRow[]): EdgeRow[] {
  if (edges.length > MAX_FACTS) {
    const words = keywords(question);
    const score = (edge: EdgeRow) => {
      const text = `${edge.entity_name} ${edge.target_text} ${edge.quote ?? ""} ${edge.scene_heading}`;
      return words.filter((word) => containsPhrase(text, word)).length;
    };
    edges = edges
      .map((edge) => ({ edge, score: score(edge) }))
      .sort((a, b) => b.score - a.score || byStoryOrder(b.edge, a.edge))
      .slice(0, MAX_FACTS)
      .map((item) => item.edge);
  }
  return edges.sort(byStoryOrder);
}

async function searchScenesByVector(
  question: string,
  scope: Scope,
  limit: number,
): Promise<SceneRow[]> {
  const queryVec = await embedQuery(question);
  if (!queryVec) return [];
  return listScenes(scope)
    .flatMap((scene) => {
      if (!scene.embedding_json) return [];
      const embedding = JSON.parse(scene.embedding_json) as number[];
      return [{ scene, score: cosine(queryVec, embedding) }];
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((item) => item.scene);
}

function mergeScenes(a: SceneRow[], b: SceneRow[], limit: number): SceneRow[] {
  const scores = new Map<number, { scene: SceneRow; score: number }>();
  for (const list of [a, b]) {
    list.forEach((scene, index) => {
      const current = scores.get(scene.id) ?? { scene, score: 0 };
      current.score += 1 / (index + 1);
      scores.set(scene.id, current);
    });
  }
  return [...scores.values()]
    .sort((x, y) => y.score - x.score)
    .slice(0, limit)
    .map((item) => item.scene);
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
