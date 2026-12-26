import { completeJson } from "./ai";
import {
  ENTITY_TYPES,
  RELATIONS,
  type EntityType,
  type ExtractedEdge,
  type ExtractedEntity,
  type ExtractionResult,
  type Relation,
} from "./types";

const SYSTEM = `You extract continuity facts from a film or TV scene.
Return JSON only with this shape:
{
  "entities": [{ "name": string, "type": "CHARACTER"|"COSTUME"|"PROP"|"LOCATION"|"FACTION"|"ATMOSPHERE" }],
  "edges": [{
    "source": string,
    "source_type": "CHARACTER"|"COSTUME"|"PROP"|"LOCATION"|"FACTION"|"ATMOSPHERE",
    "relation": "WORE"|"SAID"|"DID"|"HELD"|"STATE_CHANGE",
    "target_text": string,
    "quote": string
  }],
  "atmosphere": { "summary": string, "quote": string } | null
}
Rules:
- Use canonical names as they appear (e.g. MARA KEENE).
- Costumes are wardrobe items worn by characters. Link WORE from the CHARACTER to the costume detail.
- Props use HELD or DID.
- Capture locations and factions when present.
- Atmosphere is the public mood, political climate, or emotional tone at the END of the scene.
- Quotes must be short verbatim snippets from the scene.
- Do not invent facts that are not in the scene.`;

export async function extractScene(input: {
  episodeLabel: string;
  sceneNumber: number;
  heading: string;
  content: string;
}): Promise<ExtractionResult> {
  const raw = await completeJson<ExtractionResult>(
    SYSTEM,
    `Episode: ${input.episodeLabel}
Scene: ${input.sceneNumber}
Heading: ${input.heading}

${input.content.slice(0, 12000)}`,
  );
  return normalizeExtraction(raw);
}

function normalizeExtraction(raw: ExtractionResult): ExtractionResult {
  const entities = (raw.entities ?? [])
    .map((entity) => ({
      name: String(entity.name ?? "").trim(),
      type: asEntityType(entity.type),
    }))
    .filter(
      (entity): entity is ExtractedEntity =>
        Boolean(entity.name && entity.type),
    );

  const edges = (raw.edges ?? [])
    .map((edge) => ({
      source: String(edge.source ?? "").trim(),
      source_type: asEntityType(edge.source_type) ?? "CHARACTER",
      relation: asRelation(edge.relation),
      target_text: String(edge.target_text ?? "").trim(),
      quote: String(edge.quote ?? "").trim(),
    }))
    .filter(
      (edge): edge is ExtractedEdge =>
        Boolean(edge.source && edge.relation && edge.target_text),
    );

  const atmosphereSummary = raw.atmosphere?.summary?.trim();
  const atmosphere = atmosphereSummary
    ? {
        summary: atmosphereSummary,
        quote: String(raw.atmosphere?.quote ?? "").trim(),
      }
    : null;

  if (atmosphere) {
    entities.push({ name: "World Atmosphere", type: "ATMOSPHERE" });
    edges.push({
      source: "World Atmosphere",
      source_type: "ATMOSPHERE",
      relation: "STATE_CHANGE",
      target_text: atmosphere.summary,
      quote: atmosphere.quote,
    });
  }

  return { entities, edges, atmosphere };
}

function asEntityType(value: unknown): EntityType | null {
  const type = String(value ?? "").toUpperCase() as EntityType;
  return ENTITY_TYPES.includes(type) ? type : null;
}

function asRelation(value: unknown): Relation | null {
  const relation = String(value ?? "").toUpperCase() as Relation;
  return RELATIONS.includes(relation) ? relation : null;
}
