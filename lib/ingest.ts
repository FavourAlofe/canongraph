import { embedTexts, hasAiKey } from "./ai";
import { AI_UNAVAILABLE, userFacingAiError } from "./errors";
import {
  insertDocument,
  insertEdge,
  insertScene,
  updateSceneEmbedding,
  upsertEntity,
} from "./db";
import { extractScene } from "./extract";
import { detectKind, splitDocument } from "./parser";
import { mapPool } from "./pool";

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
  kind: "script" | "canon";
  sceneCount: number;
  entityCount: number;
  edgeCount: number;
  extracted: boolean;
  warning?: string;
};

const EXTRACT_CONCURRENCY = 3;

export async function ingestDocument(
  input: {
    text: string;
    episodeLabel: string;
    filename?: string | null;
    title?: string | null;
  },
  onProgress?: (progress: IngestProgress) => void,
): Promise<IngestResult> {
  const text = input.text.trim();
  if (!text) throw new Error("No script or canon text provided.");
  const episodeLabel = input.episodeLabel.trim();
  if (!episodeLabel) throw new Error("Episode / Doc label is required.");

  const filename = input.filename?.trim() || null;
  const kind = detectKind(filename, text);
  const title =
    input.title?.trim() ||
    filename?.replace(/\.[^.]+$/, "") ||
    episodeLabel;

  const scenes = splitDocument(text, kind, title);
  const documentId = insertDocument({
    title,
    filename,
    episodeLabel,
    kind,
    rawText: text,
  });

  const stored = scenes.map((scene) => ({
    ...scene,
    id: insertScene({
      docId: documentId,
      episodeLabel,
      sceneNumber: scene.sceneNumber,
      heading: scene.heading,
      content: scene.content,
    }),
  }));

  const emit = (
    phase: IngestProgress["phase"],
    completedScenes: number,
  ) => {
    onProgress?.({
      phase,
      title,
      episodeLabel,
      sceneCount: stored.length,
      completedScenes,
    });
  };

  emit("saved", 0);

  let entityCount = 0;
  let edgeCount = 0;
  let extracted = false;
  let warning: string | undefined;
  let completedScenes = 0;

  if (!hasAiKey()) {
    warning =
      "The script was saved, but the continuity assistant is unavailable because no AI service is configured.";
  } else {
    extracted = true;
    emit("extracting", 0);
    await mapPool(stored, EXTRACT_CONCURRENCY, async (scene) => {
      if (warning) return;
      try {
        const extraction = await extractScene({
          episodeLabel,
          sceneNumber: scene.sceneNumber,
          heading: scene.heading,
          content: scene.content,
        });
        for (const entity of extraction.entities) {
          upsertEntity(entity.name, entity.type);
          entityCount += 1;
        }
        for (const edge of extraction.edges) {
          if (!edge.relation) continue;
          const entityId = upsertEntity(edge.source, edge.source_type);
          insertEdge({
            sourceEntityId: entityId,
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
        warning = `The script was saved, but continuity notes could not be read for scene ${scene.sceneNumber}. ${userFacingAiError(error)}`;
      } finally {
        completedScenes += 1;
        emit("extracting", completedScenes);
      }
    });

    emit("embedding", stored.length);
    const vectors = await embedTexts(
      stored.map((scene) => `${scene.heading}\n${scene.content}`),
    );
    if (vectors) {
      stored.forEach((scene, index) => {
        if (vectors[index]) updateSceneEmbedding(scene.id, vectors[index]);
      });
    } else if (!warning) {
      warning =
        "The script was saved. Semantic search is unavailable, so keyword search will be used instead.";
    }
  }

  const result: IngestResult = {
    documentId,
    title,
    episodeLabel,
    kind,
    sceneCount: stored.length,
    entityCount,
    edgeCount,
    extracted,
    warning,
  };
  emit("done", stored.length);
  return result;
}
