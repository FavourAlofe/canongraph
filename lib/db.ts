import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { isDemo } from "./demo";
import { migrate } from "./migrate";
import { containsPhrase, isJunkName, keywords } from "./names";
import { joinShortNames } from "./tidy";
import type {
  AskResponse,
  DocKind,
  DocumentSummary,
  EdgeRow,
  EntityRow,
  EntityType,
  ProjectRow,
  ProjectWithDocs,
  SceneRow,
} from "./types";

const DATA_DIR = process.env.DATA_DIR?.trim() || path.join(process.cwd(), "data");
const DB_PATH = path.join(DATA_DIR, "canongraph.db");

// The version in the key makes a running dev server reopen after a schema change.
type GlobalDb = typeof globalThis & { __canongraphDbV3?: Database.Database };

const DEMO_DB_PATH = path.join(process.cwd(), "demo", "demo.db");

function openDb(): Database.Database {
  // The demo never opens the writer's database, only the bundled sample.
  if (isDemo()) return new Database(DEMO_DB_PATH, { readonly: true, fileMustExist: true });
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");
  db.pragma("busy_timeout = 5000");
  db.pragma("foreign_keys = ON");
  migrate(db);
  return db;
}

export function getDb(): Database.Database {
  const g = globalThis as GlobalDb;
  if (!g.__canongraphDbV3) {
    g.__canongraphDbV3 = openDb();
  }
  return g.__canongraphDbV3;
}

/** Which scripts a question is allowed to look at. */
export type Scope = {
  projectIds: number[];
  /** False means only the newest draft of each episode counts as canon. */
  allDrafts: boolean;
};

const IS_LATEST = `d.draft = (
  SELECT MAX(x.draft) FROM documents x
  WHERE x.project_id = d.project_id AND x.kind = d.kind
    AND x.episode_label = d.episode_label COLLATE NOCASE)`;

function inScope(scope: Scope): string {
  const ids = scope.projectIds.map(() => "?").join(",") || "NULL";
  return `d.project_id IN (${ids})${scope.allDrafts ? "" : ` AND ${IS_LATEST}`}`;
}

const SCENE_COLUMNS = `s.id, s.doc_id, d.project_id, p.name AS project_name, d.draft,
  s.episode_label, s.scene_number, s.heading, s.content, s.embedding_json`;

const EDGE_SELECT = `
  SELECT e.id, e.source_entity_id, ent.name AS entity_name, ent.type AS entity_type,
         e.relation, e.target_text, e.episode_label, e.scene_number, e.scene_id,
         s.heading AS scene_heading, e.quote, d.project_id, p.name AS project_name, d.draft
  FROM edges e
  JOIN entities ent ON ent.id = e.source_entity_id
  JOIN scenes s ON s.id = e.scene_id
  JOIN documents d ON d.id = s.doc_id
  JOIN projects p ON p.id = d.project_id`;

type StoryPosition = Pick<
  EdgeRow,
  "project_name" | "episode_label" | "draft" | "scene_number" | "id"
>;

/** Sorts S01E2 before S01E10, which plain text sorting gets wrong. */
export function byStoryOrder(a: StoryPosition, b: StoryPosition): number {
  return (
    a.project_name.localeCompare(b.project_name) ||
    a.episode_label.localeCompare(b.episode_label, undefined, { numeric: true }) ||
    a.draft - b.draft ||
    a.scene_number - b.scene_number ||
    a.id - b.id
  );
}

/** Answers to the suggested questions, saved when the demo file is built. */
export function findSavedAnswer(question: string): AskResponse | null {
  const row = getDb()
    .prepare(`SELECT response_json FROM saved_answers WHERE question = ? COLLATE NOCASE`)
    .get(question.trim()) as { response_json: string } | undefined;
  return row ? (JSON.parse(row.response_json) as AskResponse) : null;
}

// ---------- Projects ----------

export function getProject(id: number): ProjectRow | undefined {
  return getDb()
    .prepare(`SELECT id, name, universe FROM projects WHERE id = ?`)
    .get(id) as ProjectRow | undefined;
}

export function listProjects(): ProjectWithDocs[] {
  const db = getDb();
  const projects = db
    .prepare(`SELECT id, name, universe FROM projects ORDER BY name COLLATE NOCASE`)
    .all() as ProjectRow[];
  const docs = db
    .prepare(
      `SELECT d.id, d.project_id, d.title, d.filename, d.episode_label, d.kind, d.draft,
              (${IS_LATEST}) AS is_latest
       FROM documents d`,
    )
    .all() as DocumentSummary[];
  docs.sort(
    (a, b) =>
      a.episode_label.localeCompare(b.episode_label, undefined, { numeric: true }) ||
      b.draft - a.draft,
  );
  return projects.map((project) => ({
    ...project,
    docs: docs.filter((doc) => doc.project_id === project.id),
  }));
}

export function findOrCreateProject(name: string): ProjectRow {
  const db = getDb();
  const trimmed = name.trim();
  if (!trimmed) throw new Error("Project name is required.");
  const existing = db
    .prepare(`SELECT id, name, universe FROM projects WHERE name = ? COLLATE NOCASE`)
    .get(trimmed) as ProjectRow | undefined;
  if (existing) return existing;
  const result = db.prepare(`INSERT INTO projects (name) VALUES (?)`).run(trimmed);
  return { id: Number(result.lastInsertRowid), name: trimmed, universe: null };
}

export function setProjectUniverse(id: number, universe: string | null) {
  getDb()
    .prepare(`UPDATE projects SET universe = ? WHERE id = ?`)
    .run(universe?.trim() || null, id);
}

/** The project itself, plus every project that shares its universe. */
export function universeProjects(project: ProjectRow): ProjectRow[] {
  if (!project.universe) return [project];
  return getDb()
    .prepare(
      `SELECT id, name, universe FROM projects
       WHERE universe = ? COLLATE NOCASE ORDER BY name COLLATE NOCASE`,
    )
    .all(project.universe) as ProjectRow[];
}

export function deleteProject(id: number) {
  const db = getDb();
  db.transaction(() => {
    const docs = db
      .prepare(`SELECT id FROM documents WHERE project_id = ?`)
      .all(id) as { id: number }[];
    docs.forEach((doc) => removeDocumentRows(db, doc.id));
    db.prepare(`DELETE FROM entities WHERE project_id = ?`).run(id);
    db.prepare(`DELETE FROM projects WHERE id = ?`).run(id);
  })();
}

// ---------- Documents and scenes ----------

export function findSameText(
  projectId: number,
  episodeLabel: string,
  rawText: string,
): { id: number; draft: number; facts: number } | undefined {
  return getDb()
    .prepare(
      `SELECT d.id, d.draft,
              (SELECT COUNT(*) FROM edges e JOIN scenes s ON s.id = e.scene_id
               WHERE s.doc_id = d.id) AS facts
       FROM documents d
       WHERE d.project_id = ? AND d.episode_label = ? COLLATE NOCASE AND d.raw_text = ?`,
    )
    .get(projectId, episodeLabel, rawText) as
    | { id: number; draft: number; facts: number }
    | undefined;
}

export type NewScene = { sceneNumber: number; heading: string; content: string };

/** Saves a script and its scenes together. A repeated label becomes the next draft. */
export function insertDocument(input: {
  projectId: number;
  title: string;
  filename: string | null;
  episodeLabel: string;
  kind: DocKind;
  rawText: string;
  scenes: NewScene[];
}): { documentId: number; draft: number; sceneIds: number[] } {
  const db = getDb();
  return db.transaction(() => {
    const { draft } = db
      .prepare(
        `SELECT COALESCE(MAX(draft), 0) + 1 AS draft FROM documents
         WHERE project_id = ? AND episode_label = ? COLLATE NOCASE AND kind = ?`,
      )
      .get(input.projectId, input.episodeLabel, input.kind) as { draft: number };
    const documentId = Number(
      db
        .prepare(
          `INSERT INTO documents (project_id, title, filename, episode_label, kind, raw_text, draft)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          input.projectId,
          input.title,
          input.filename,
          input.episodeLabel,
          input.kind,
          input.rawText,
          draft,
        ).lastInsertRowid,
    );
    const addScene = db.prepare(
      `INSERT INTO scenes (doc_id, episode_label, scene_number, heading, content)
       VALUES (?, ?, ?, ?, ?)`,
    );
    const addToIndex = db.prepare(
      `INSERT INTO scenes_fts (rowid, heading, content, episode_label) VALUES (?, ?, ?, ?)`,
    );
    const sceneIds = input.scenes.map((scene) => {
      const id = Number(
        addScene.run(
          documentId,
          input.episodeLabel,
          scene.sceneNumber,
          scene.heading,
          scene.content,
        ).lastInsertRowid,
      );
      addToIndex.run(id, scene.heading, scene.content, input.episodeLabel);
      return id;
    });
    return { documentId, draft, sceneIds };
  })();
}

function removeDocumentRows(db: Database.Database, id: number) {
  const scenes = `SELECT id FROM scenes WHERE doc_id = ?`;
  db.prepare(`DELETE FROM edges WHERE scene_id IN (${scenes})`).run(id);
  db.prepare(`DELETE FROM scenes_fts WHERE rowid IN (${scenes})`).run(id);
  db.prepare(`DELETE FROM documents WHERE id = ?`).run(id);
}

export function deleteDocument(id: number): boolean {
  const db = getDb();
  return db.transaction(() => {
    const doc = db
      .prepare(`SELECT project_id FROM documents WHERE id = ?`)
      .get(id) as { project_id: number } | undefined;
    if (!doc) return false;
    removeDocumentRows(db, id);

    // Drop entities that no remaining script in the project mentions.
    const remaining = (
      db
        .prepare(`SELECT raw_text FROM documents WHERE project_id = ?`)
        .all(doc.project_id) as { raw_text: string }[]
    )
      .map((row) => row.raw_text)
      .join("\n");
    const unused = db
      .prepare(
        `SELECT id, name FROM entities ent WHERE project_id = ?
         AND NOT EXISTS (SELECT 1 FROM edges e WHERE e.source_entity_id = ent.id)`,
      )
      .all(doc.project_id) as { id: number; name: string }[];
    const drop = db.prepare(`DELETE FROM entities WHERE id = ?`);
    unused
      .filter((entity) => !containsPhrase(remaining, entity.name))
      .forEach((entity) => drop.run(entity.id));
    return true;
  })();
}

export function updateSceneEmbedding(sceneId: number, embedding: number[]) {
  getDb()
    .prepare(`UPDATE scenes SET embedding_json = ? WHERE id = ?`)
    .run(JSON.stringify(embedding), sceneId);
}

export function listScenes(scope: Scope): SceneRow[] {
  return getDb()
    .prepare(
      `SELECT ${SCENE_COLUMNS} FROM scenes s
       JOIN documents d ON d.id = s.doc_id JOIN projects p ON p.id = d.project_id
       WHERE ${inScope(scope)}`,
    )
    .all(...scope.projectIds) as SceneRow[];
}

export function searchScenesFts(
  question: string,
  scope: Scope,
  limit: number,
): SceneRow[] {
  const match = keywords(question)
    .map((word) => `"${word}"`)
    .join(" OR ");
  if (!match) return [];
  return getDb()
    .prepare(
      `SELECT ${SCENE_COLUMNS} FROM scenes_fts
       JOIN scenes s ON s.id = scenes_fts.rowid
       JOIN documents d ON d.id = s.doc_id JOIN projects p ON p.id = d.project_id
       WHERE scenes_fts MATCH ? AND ${inScope(scope)}
       ORDER BY rank LIMIT ?`,
    )
    .all(match, ...scope.projectIds, limit) as SceneRow[];
}

// ---------- Entities and facts ----------

export function upsertEntity(
  projectId: number,
  name: string,
  type: EntityType,
): number {
  const db = getDb();
  const trimmed = name.trim();
  const existing = db
    .prepare(
      `SELECT id FROM entities WHERE project_id = ? AND name = ? COLLATE NOCASE AND type = ?`,
    )
    .get(projectId, trimmed, type) as { id: number } | undefined;
  if (existing) return existing.id;
  const result = db
    .prepare(`INSERT INTO entities (project_id, name, type) VALUES (?, ?, ?)`)
    .run(projectId, trimmed, type);
  return Number(result.lastInsertRowid);
}

export function tidyProject(projectId: number) {
  const db = getDb();
  db.transaction(() => joinShortNames(db, projectId))();
}

export function insertEdge(input: {
  sourceEntityId: number;
  relation: string;
  targetText: string;
  episodeLabel: string;
  sceneNumber: number;
  sceneId: number;
  quote: string | null;
}) {
  getDb()
    .prepare(
      `INSERT INTO edges (
         source_entity_id, relation, target_text, episode_label, scene_number, scene_id, quote
       ) VALUES (@sourceEntityId, @relation, @targetText, @episodeLabel, @sceneNumber, @sceneId, @quote)`,
    )
    .run(input);
}

export function listEntities(projectIds: number[], type?: EntityType): EntityRow[] {
  if (projectIds.length === 0) return [];
  const rows = getDb()
    .prepare(
      `SELECT id, project_id, name, type FROM entities
       WHERE project_id IN (${projectIds.map(() => "?").join(",")})
       ${type ? "AND type = ?" : ""}
       ORDER BY type, name COLLATE NOCASE`,
    )
    .all(...projectIds, ...(type ? [type] : [])) as EntityRow[];
  return rows.filter((entity) => !isJunkName(entity.name));
}

export function getEntity(id: number): EntityRow | undefined {
  return getDb()
    .prepare(`SELECT id, project_id, name, type FROM entities WHERE id = ?`)
    .get(id) as EntityRow | undefined;
}

/**
 * Facts about an entity. Facts are stored under the character involved, so for
 * props, costumes, places and factions this also finds facts that mention them.
 */
export function listEdgesForEntity(entity: EntityRow, scope: Scope): EdgeRow[] {
  const db = getDb();
  const own = db
    .prepare(`${EDGE_SELECT} WHERE e.source_entity_id = ? AND ${inScope(scope)}`)
    .all(entity.id, ...scope.projectIds) as EdgeRow[];
  if (entity.type === "CHARACTER" || entity.type === "ATMOSPHERE") {
    return own.sort(byStoryOrder);
  }

  const seen = new Set(own.map((edge) => edge.id));
  const mentions = (
    db
      .prepare(`${EDGE_SELECT} WHERE ent.project_id = ? AND ${inScope(scope)}`)
      .all(entity.project_id, ...scope.projectIds) as EdgeRow[]
  ).filter((edge) => {
    if (seen.has(edge.id)) return false;
    const where = entity.type === "LOCATION" ? edge.scene_heading : "";
    return containsPhrase(
      `${edge.target_text} | ${edge.quote ?? ""} | ${where}`,
      entity.name,
    );
  });
  return [...own, ...mentions].sort(byStoryOrder);
}

/** Facts sharing at least two words with the question, or one if it has only one. */
export function searchEdges(question: string, scope: Scope): EdgeRow[] {
  const words = keywords(question);
  if (words.length === 0) return [];
  const needed = Math.min(2, words.length);
  return (
    getDb().prepare(`${EDGE_SELECT} WHERE ${inScope(scope)}`).all(...scope.projectIds) as EdgeRow[]
  ).filter((edge) => {
    const text = `${edge.entity_name} ${edge.target_text} ${edge.quote ?? ""}`;
    return words.filter((word) => containsPhrase(text, word)).length >= needed;
  });
}

export function getStats() {
  const db = getDb();
  const count = (table: string) =>
    (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
  return {
    projects: count("projects"),
    documents: count("documents"),
    scenes: count("scenes"),
    entities: count("entities"),
    edges: count("edges"),
  };
}
