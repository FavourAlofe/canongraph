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

export type DocKind = "script" | "canon";

export type ProjectRow = {
  id: number;
  name: string;
  /** Projects with the same universe name can answer questions together. */
  universe: string | null;
};

export type DocumentSummary = {
  id: number;
  project_id: number;
  title: string;
  filename: string | null;
  episode_label: string;
  kind: DocKind;
  draft: number;
  is_latest: number;
};

export type ProjectWithDocs = ProjectRow & { docs: DocumentSummary[] };

export type SceneRow = {
  id: number;
  doc_id: number;
  project_id: number;
  project_name: string;
  draft: number;
  episode_label: string;
  scene_number: number;
  heading: string;
  content: string;
  embedding_json: string | null;
};

export type EntityRow = {
  id: number;
  project_id: number;
  name: string;
  type: EntityType;
};

export type EdgeRow = {
  id: number;
  source_entity_id: number;
  entity_name: string;
  entity_type: EntityType;
  relation: string;
  target_text: string;
  episode_label: string;
  scene_number: number;
  scene_id: number;
  scene_heading: string;
  quote: string | null;
  project_id: number;
  project_name: string;
  draft: number;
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
  scene_id: number;
  citation: string;
  heading: string;
  snippet: string;
};

export type ContinuityIssue = {
  issue: string;
  citations: string[];
};

export type AskResponse = {
  answer: string;
  issues: ContinuityIssue[];
  sources: SourceCard[];
  comparedDrafts: boolean;
  projectNames: string[];
};
