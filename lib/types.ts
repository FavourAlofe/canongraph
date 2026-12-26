export const ENTITY_TYPES = [
  "CHARACTER",
  "COSTUME",
  "PROP",
  "LOCATION",
  "FACTION",
  "ATMOSPHERE",
] as const;

export type EntityType = (typeof ENTITY_TYPES)[number];

export const RELATIONS = [
  "WORE",
  "SAID",
  "DID",
  "HELD",
  "STATE_CHANGE",
] as const;

export type Relation = (typeof RELATIONS)[number];

export type DocumentRow = {
  id: number;
  title: string;
  filename: string | null;
  episode_label: string;
  kind: "script" | "canon";
  raw_text: string;
  created_at: string;
};

export type SceneRow = {
  id: number;
  doc_id: number;
  episode_label: string;
  scene_number: number;
  heading: string;
  content: string;
  embedding_json: string | null;
};

export type EntityRow = {
  id: number;
  name: string;
  type: EntityType;
};

export type EdgeRow = {
  id: number;
  source_entity_id: number;
  relation: string;
  target_text: string;
  episode_label: string;
  scene_number: number;
  scene_id: number | null;
  quote: string | null;
};

export type ParsedScene = {
  sceneNumber: number;
  heading: string;
  content: string;
};

export type ExtractedEntity = {
  name: string;
  type: EntityType;
};

export type ExtractedEdge = {
  source: string;
  source_type: EntityType;
  relation: Relation;
  target_text: string;
  quote: string;
};

export type ExtractionResult = {
  entities: ExtractedEntity[];
  edges: ExtractedEdge[];
  atmosphere: {
    summary: string;
    quote: string;
  } | null;
};

export type SourceCard = {
  episode_label: string;
  scene_number: number;
  heading: string;
  snippet: string;
  scene_id: number;
};

export type AskResponse = {
  answer: string;
  sources: SourceCard[];
  graphHits: number;
  sceneHits: number;
};
