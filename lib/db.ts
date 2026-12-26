import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import type {
  DocumentRow,
  EdgeRow,
  EntityRow,
  EntityType,
  SceneRow,
} from "./types";

const DATA_DIR = process.env.DATA_DIR?.trim() || path.join(process.cwd(), "data");
const DB_PATH = path.join(DATA_DIR, "canongraph.db");

type GlobalDb = typeof globalThis & { __canongraphDb?: Database.Database };

function openDb(): Database.Database {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  migrate(db);
  return db;
}

function migrate(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      filename TEXT,
      episode_label TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'script',
      raw_text TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS scenes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      doc_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      episode_label TEXT NOT NULL,
      scene_number INTEGER NOT NULL,
      heading TEXT NOT NULL,
      content TEXT NOT NULL,
      embedding_json TEXT
    );

    CREATE VIRTUAL TABLE IF NOT EXISTS scenes_fts USING fts5(
      heading,
      content,
      episode_label,
      tokenize = 'porter'
    );

    CREATE TABLE IF NOT EXISTS entities (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('CHARACTER','COSTUME','PROP','LOCATION','FACTION','ATMOSPHERE'))
    );

    CREATE UNIQUE INDEX IF NOT EXISTS entities_name_type
      ON entities (name COLLATE NOCASE, type);

    CREATE TABLE IF NOT EXISTS edges (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source_entity_id INTEGER NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
      relation TEXT NOT NULL,
      target_text TEXT NOT NULL,
      episode_label TEXT NOT NULL,
      scene_number INTEGER NOT NULL,
      scene_id INTEGER REFERENCES scenes(id) ON DELETE SET NULL,
      quote TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_scenes_doc ON scenes(doc_id);
    CREATE INDEX IF NOT EXISTS idx_edges_entity ON edges(source_entity_id);
    CREATE INDEX IF NOT EXISTS idx_edges_scene ON edges(scene_id);
  `);
}

export function getDb(): Database.Database {
  const g = globalThis as GlobalDb;
  if (!g.__canongraphDb) {
    g.__canongraphDb = openDb();
  }
  return g.__canongraphDb;
}

export function listDocuments(): DocumentRow[] {
  return getDb()
    .prepare(
      `SELECT id, title, filename, episode_label, kind, raw_text, created_at
       FROM documents ORDER BY id DESC`,
    )
    .all() as DocumentRow[];
}

export function getStats() {
  const db = getDb();
  const documents = (
    db.prepare(`SELECT COUNT(*) AS n FROM documents`).get() as { n: number }
  ).n;
  const scenes = (
    db.prepare(`SELECT COUNT(*) AS n FROM scenes`).get() as { n: number }
  ).n;
  const entities = (
    db.prepare(`SELECT COUNT(*) AS n FROM entities`).get() as { n: number }
  ).n;
  const edges = (
    db.prepare(`SELECT COUNT(*) AS n FROM edges`).get() as { n: number }
  ).n;
  return { documents, scenes, entities, edges };
}

export function insertDocument(input: {
  title: string;
  filename: string | null;
  episodeLabel: string;
  kind: "script" | "canon";
  rawText: string;
}): number {
  const result = getDb()
    .prepare(
      `INSERT INTO documents (title, filename, episode_label, kind, raw_text)
       VALUES (@title, @filename, @episodeLabel, @kind, @rawText)`,
    )
    .run(input);
  return Number(result.lastInsertRowid);
}

export function insertScene(input: {
  docId: number;
  episodeLabel: string;
  sceneNumber: number;
  heading: string;
  content: string;
}): number {
  const db = getDb();
  const result = db
    .prepare(
      `INSERT INTO scenes (doc_id, episode_label, scene_number, heading, content)
       VALUES (@docId, @episodeLabel, @sceneNumber, @heading, @content)`,
    )
    .run(input);
  const id = Number(result.lastInsertRowid);
  db.prepare(
    `INSERT INTO scenes_fts (rowid, heading, content, episode_label)
     VALUES (?, ?, ?, ?)`,
  ).run(id, input.heading, input.content, input.episodeLabel);
  return id;
}

export function updateSceneEmbedding(sceneId: number, embedding: number[]) {
  getDb()
    .prepare(`UPDATE scenes SET embedding_json = ? WHERE id = ?`)
    .run(JSON.stringify(embedding), sceneId);
}

export function listScenes(): SceneRow[] {
  return getDb()
    .prepare(
      `SELECT id, doc_id, episode_label, scene_number, heading, content, embedding_json
       FROM scenes ORDER BY episode_label, scene_number, id`,
    )
    .all() as SceneRow[];
}

export function getScene(id: number): SceneRow | undefined {
  return getDb()
    .prepare(
      `SELECT id, doc_id, episode_label, scene_number, heading, content, embedding_json
       FROM scenes WHERE id = ?`,
    )
    .get(id) as SceneRow | undefined;
}

export function upsertEntity(name: string, type: EntityType): number {
  const db = getDb();
  const trimmed = name.trim();
  const existing = db
    .prepare(
      `SELECT id FROM entities WHERE name = ? COLLATE NOCASE AND type = ?`,
    )
    .get(trimmed, type) as { id: number } | undefined;
  if (existing) return existing.id;
  const result = db
    .prepare(`INSERT INTO entities (name, type) VALUES (?, ?)`)
    .run(trimmed, type);
  return Number(result.lastInsertRowid);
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

export function listEntities(type?: EntityType): EntityRow[] {
  if (type) {
    return getDb()
      .prepare(
        `SELECT id, name, type FROM entities WHERE type = ? ORDER BY name COLLATE NOCASE`,
      )
      .all(type) as EntityRow[];
  }
  return getDb()
    .prepare(
      `SELECT id, name, type FROM entities ORDER BY type, name COLLATE NOCASE`,
    )
    .all() as EntityRow[];
}

export function getEntity(id: number): EntityRow | undefined {
  return getDb()
    .prepare(`SELECT id, name, type FROM entities WHERE id = ?`)
    .get(id) as EntityRow | undefined;
}

export type EdgeWithEntity = EdgeRow & {
  entity_name: string;
  entity_type: EntityType;
};

export function listEdgesForEntities(entityIds: number[]): EdgeWithEntity[] {
  if (entityIds.length === 0) return [];
  const placeholders = entityIds.map(() => "?").join(",");
  return getDb()
    .prepare(
      `SELECT e.id, e.source_entity_id, e.relation, e.target_text, e.episode_label,
              e.scene_number, e.scene_id, e.quote, ent.name AS entity_name, ent.type AS entity_type
       FROM edges e
       JOIN entities ent ON ent.id = e.source_entity_id
       WHERE e.source_entity_id IN (${placeholders})
       ORDER BY e.episode_label, e.scene_number, e.id`,
    )
    .all(...entityIds) as EdgeWithEntity[];
}

export function listEdgesForEntity(entityId: number): EdgeWithEntity[] {
  return listEdgesForEntities([entityId]);
}

export function searchEdgesByKeyword(query: string, limit = 20): EdgeWithEntity[] {
  const like = `%${query.trim()}%`;
  return getDb()
    .prepare(
      `SELECT e.id, e.source_entity_id, e.relation, e.target_text, e.episode_label,
              e.scene_number, e.scene_id, e.quote, ent.name AS entity_name, ent.type AS entity_type
       FROM edges e
       JOIN entities ent ON ent.id = e.source_entity_id
       WHERE ent.name LIKE ? OR e.target_text LIKE ? OR e.quote LIKE ? OR e.relation LIKE ?
       ORDER BY e.episode_label, e.scene_number, e.id
       LIMIT ?`,
    )
    .all(like, like, like, like, limit) as EdgeWithEntity[];
}

export function searchScenesFts(query: string, limit = 8): SceneRow[] {
  const fts = toFtsQuery(query);
  if (!fts) return [];
  try {
    return getDb()
      .prepare(
        `SELECT s.id, s.doc_id, s.episode_label, s.scene_number, s.heading, s.content, s.embedding_json
         FROM scenes_fts
         JOIN scenes s ON s.id = scenes_fts.rowid
         WHERE scenes_fts MATCH ?
         ORDER BY rank
         LIMIT ?`,
      )
      .all(fts, limit) as SceneRow[];
  } catch {
    return [];
  }
}

export function toFtsQuery(query: string): string {
  const tokens = query
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length > 1);
  if (tokens.length === 0) return "";
  return tokens.map((token) => `"${token.replace(/"/g, "")}"`).join(" OR ");
}

export function resetCanon() {
  const db = getDb();
  db.exec(`
    DELETE FROM edges;
    DELETE FROM entities;
    DELETE FROM scenes_fts;
    DELETE FROM scenes;
    DELETE FROM documents;
  `);
}
