import { completeText, hasAiKey } from "./ai";
import { AI_UNAVAILABLE } from "./errors";
import { getStats } from "./db";
import { formatCitation, retrieveEvidence } from "./search";
import type { AskResponse } from "./types";

const NOT_FOUND = "Not found in uploaded scripts/bibles.";

export async function answerQuestion(question: string): Promise<AskResponse> {
  const trimmed = question.trim();
  if (!trimmed) {
    return { answer: NOT_FOUND, sources: [], graphHits: 0, sceneHits: 0 };
  }

  const stats = getStats();
  if (stats.documents === 0) {
    return {
      answer: NOT_FOUND,
      sources: [],
      graphHits: 0,
      sceneHits: 0,
    };
  }

  if (!hasAiKey()) {
    throw new Error(AI_UNAVAILABLE.missing);
  }

  const evidence = await retrieveEvidence(trimmed);
  if (evidence.edges.length === 0 && evidence.scenes.length === 0) {
    return {
      answer: NOT_FOUND,
      sources: [],
      graphHits: 0,
      sceneHits: 0,
    };
  }

  const graphBlock =
    evidence.edges.length === 0
      ? "(no matching entity-graph edges)"
      : evidence.edges
          .map(
            (edge) =>
              `${formatCitation(edge.episode_label, edge.scene_number)} ${edge.entity_name} (${edge.entity_type}) —[${edge.relation}]→ ${edge.target_text}${edge.quote ? ` | quote: "${edge.quote}"` : ""}`,
          )
          .join("\n");

  const sceneBlock =
    evidence.scenes.length === 0
      ? "(no matching scenes)"
      : evidence.scenes
          .map(
            (scene) =>
              `${formatCitation(scene.episode_label, scene.scene_number)} ${scene.heading}\n${scene.content.slice(0, 1800)}`,
          )
          .join("\n\n");

  const answer = await completeText(
    `You are CanonGraph, a continuity tracker for film and TV.
Answer ONLY from the supplied Entity Graph edges and scene excerpts.
Every factual claim MUST include an inline citation like [S01E01 / Scene 2].
If the evidence does not contain the answer, reply exactly: ${NOT_FOUND}
Never invent wardrobe, props, actions, or atmosphere.`,
    `Question: ${trimmed}

ENTITY GRAPH:
${graphBlock}

SCENE EXCERPTS:
${sceneBlock}`,
  );

  return {
    answer,
    sources: evidence.sources,
    graphHits: evidence.edges.length,
    sceneHits: evidence.scenes.length,
  };
}
