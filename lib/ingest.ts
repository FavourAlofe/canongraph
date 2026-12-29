import { embedTexts, hasAiKey } from "./ai";
import {
  findSameText,
  getProject,
  insertDocument,
  insertEdge,
  tidyProject,
  updateSceneEmbedding,
  upsertEntity,
} from "./db";
import { AI_UNAVAILABLE, userFacingAiError } from "./errors";
import { extractScene } from "./extract";
import { detectKind, splitDocument } from "./parser";
import { mapPool } from "./pool";
import type { DocKind, ParsedScene } from "./types";

export type IngestProgress = {
  phase: "saved" | "extracting" | "embedding" | "done";
  title: string;
  episodeLabel: string;
  sceneCount: number;
  completedScenes: number;
};

export type IngestResult = {
  documentId: number;
  title: string;
  episodeLabel: string;
  kind: DocKind;
  draft: number;
  sceneCount: number;
  edgeCount: number;
  warning?: string;
};

const EXTRACT_CONCURRENCY = 3;
const EXTRACT_ATTEMPTS = 2;
const MAX_TEXT_CHARS = 2_000_000;

/** Errors that every later scene would hit too, so there is no point going on. */
const FATAL_AI_ERRORS: string[] = [
  AI_UNAVAILABLE.missing,
  AI_UNAVAILABLE.credentials,
  AI_UNAVAILABLE.quota,
];

type StoredScene = ParsedScene & { id: number };

export async function ingestDocument(
  input: {
    projectId: number;
    text: string;
    episodeLabel: string;
    filename?: string | null;
    title?: string | null;
  },
  onProgress?: (progress: IngestProgress) => void,
): Promise<IngestResult> {
  const text = input.text.trim();
  if (!text) throw new Error("No script or canon text provided.");
  if (text.length > MAX_TEXT_CHARS) {
    throw new Error("That file is too large. Split it into episodes or parts first.");
  }
  const episodeLabel = input.episodeLabel.trim();
  if (!episodeLabel) throw new Error("Episode / Doc label is required.");
  if (!getProject(input.projectId)) throw new Error("Choose a project first.");

  const same = findSameText(input.projectId, episodeLabel, text);
  if (same) {
    throw new Error(
      `This exact text is already saved as ${episodeLabel} draft ${same.draft}. Delete that one first if you want it read again.`,
    );
  }

  const filename = input.filename?.trim() || null;
  const kind = detectKind(filename, text);
  const title =
    input.title?.trim() || filename?.replace(/\.[^.]+$/, "") || episodeLabel;
  const scenes = splitDocument(text, kind, title);
  const { documentId, draft, sceneIds } = insertDocument({
    projectId: input.projectId,
    title,
    filename,
    episodeLabel,
    kind,
    rawText: text,
    scenes,
  });
  const stored = scenes.map((scene, index) => ({ ...scene, id: sceneIds[index] }));

  const emit = (phase: IngestProgress["phase"], completedScenes: number) =>
    onProgress?.({
      phase,
      title,
      episodeLabel,
      sceneCount: stored.length,
      completedScenes,
    });
  emit("saved", 0);

  let edgeCount = 0;
  let warning: string | undefined;
  if (!hasAiKey()) {
    warning = `The script was saved, but no facts were read. ${AI_UNAVAILABLE.missing}`;
  } else {
    emit("extracting", 0);
    const extraction = await extractAll(input.projectId, episodeLabel, stored, (done) =>
      emit("extracting", done),
    );
    tidyProject(input.projectId);
    edgeCount = extraction.edgeCount;
    warning = extraction.warning;

    emit("embedding", stored.length);
    const vectors = await embedTexts(
      stored.map((scene) => `${scene.heading}\n${scene.content}`),
    );
    if (vectors) {
      stored.forEach((scene, index) => updateSceneEmbedding(scene.id, vectors[index]));
    } else {
      warning ??=
        "The script was saved. Semantic search is unavailable, so keyword search will be used instead.";
    }
  }

  emit("done", stored.length);
  return {
    documentId,
    title,
    episodeLabel,
    kind,
    draft,
    sceneCount: stored.length,
    edgeCount,
    warning,
  };
}

async function extractAll(
  projectId: number,
  episodeLabel: string,
  scenes: StoredScene[],
  onScene: (completed: number) => void,
): Promise<{ edgeCount: number; warning?: string }> {
  const failed: number[] = [];
  let edgeCount = 0;
  let completed = 0;
  let lastError = "";
  let stopped = false;

  await mapPool(scenes, EXTRACT_CONCURRENCY, async (scene) => {
    if (stopped) {
      failed.push(scene.sceneNumber);
      return;
    }
    try {
      const extraction = await withRetry(() => extractScene({ ...scene, episodeLabel }));
      for (const entity of extraction.entities) {
        upsertEntity(projectId, entity.name, entity.type);
      }
      for (const edge of extraction.edges) {
        insertEdge({
          sourceEntityId: upsertEntity(projectId, edge.source, edge.source_type),
          relation: edge.relation,
          targetText: edge.target_text,
          episodeLabel,
          sceneNumber: scene.sceneNumber,
          sceneId: scene.id,
          quote: edge.quote || null,
        });
        edgeCount += 1;
      }
    } catch (error) {
      console.error(`Could not read scene ${scene.sceneNumber}.`, error);
      failed.push(scene.sceneNumber);
      lastError = userFacingAiError(error);
      stopped = FATAL_AI_ERRORS.includes(lastError);
    } finally {
      completed += 1;
      onScene(completed);
    }
  });

  if (failed.length === 0) return { edgeCount };
  failed.sort((a, b) => a - b);
  const shown = failed.slice(0, 8).join(", ") + (failed.length > 8 ? "…" : "");
  return {
    edgeCount,
    warning: `The script was saved, but facts are missing for ${failed.length} of ${scenes.length} scenes (${shown}). ${lastError}`,
  };
}

async function withRetry<T>(work: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await work();
    } catch (error) {
      const fatal = error instanceof Error && FATAL_AI_ERRORS.includes(error.message);
      if (fatal || attempt >= EXTRACT_ATTEMPTS) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
    }
  }
}
