import path from "node:path";
import type Database from "better-sqlite3";
import { containsPhrase } from "./names";
import { joinAtmosphere, joinShortNames } from "./tidy";

const SCHEMA_VERSION = 3;

export function migrate(db: Database.Database) {
  const version = db.pragma("user_version", { simple: true }) as number;
  if (version >= SCHEMA_VERSION) return;

  const hasData = Boolean(
    db
      .prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'documents'`)
      .get(),
  );
  const isLegacy = hasData && version < 2;
  if (hasData) backup(db);

  db.transaction(() => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS projects (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        universe TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE UNIQUE INDEX IF NOT EXISTS projects_name ON projects (name COLLATE NOCASE);
    `);
    if (isLegacy) {
      splitLegacyIntoProjects(db);
    } else if (!hasData) {
      createTables(db);
    }
    db.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS entities_project_name_type
        ON entities (project_id, name COLLATE NOCASE, type);
      CREATE INDEX IF NOT EXISTS idx_documents_project ON documents(project_id);
      CREATE INDEX IF NOT EXISTS idx_scenes_doc ON scenes(doc_id);
      CREATE INDEX IF NOT EXISTS idx_edges_entity ON edges(source_entity_id);
      CREATE INDEX IF NOT EXISTS idx_edges_scene ON edges(scene_id);
    `);
    const projects = db.prepare(`SELECT id FROM projects`).all() as { id: number }[];
    for (const project of projects) {
      joinShortNames(db, project.id);
      joinAtmosphere(db, project.id);
    }
    db.pragma(`user_version = ${SCHEMA_VERSION}`);
  })();
}

function backup(db: Database.Database) {
  const file = path.join(path.dirname(db.name), `before-update-${Date.now()}.db`);
  db.prepare(`VACUUM INTO ?`).run(file);
}

function createTables(db: Database.Database) {
  db.exec(`
    CREATE TABLE documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      filename TEXT,
      episode_label TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'script',
      raw_text TEXT NOT NULL,
      draft INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE scenes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      doc_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      episode_label TEXT NOT NULL,
      scene_number INTEGER NOT NULL,
      heading TEXT NOT NULL,
      content TEXT NOT NULL,
      embedding_json TEXT
    );
    CREATE VIRTUAL TABLE scenes_fts USING fts5(
      heading, content, episode_label, tokenize = 'porter'
    );
    CREATE TABLE entities (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('CHARACTER','COSTUME','PROP','LOCATION','FACTION','ATMOSPHERE'))
    );
    CREATE TABLE edges (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source_entity_id INTEGER NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
      relation TEXT NOT NULL,
      target_text TEXT NOT NULL,
      episode_label TEXT NOT NULL,
      scene_number INTEGER NOT NULL,
      scene_id INTEGER REFERENCES scenes(id) ON DELETE SET NULL,
      quote TEXT
    );
  `);
}

/**
 * The first version kept every script in one pile. Each title becomes its own
 * project ("The Last Signal — Ep 1" and "— Ep 2" share one), and each entity is
 * copied into the projects that actually use it.
 */
function splitLegacyIntoProjects(db: Database.Database) {
  db.exec(`
    ALTER TABLE documents ADD COLUMN project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE;
    ALTER TABLE documents ADD COLUMN draft INTEGER NOT NULL DEFAULT 1;
    ALTER TABLE entities ADD COLUMN project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE;
    DROP INDEX IF EXISTS entities_name_type;
    DELETE FROM edges WHERE scene_id IS NULL;
  `);

  const docs = db
    .prepare(`SELECT id, title, episode_label, kind, raw_text FROM documents ORDER BY id`)
    .all() as {
    id: number;
    title: string;
    episode_label: string;
    kind: string;
    raw_text: string;
  }[];
  const projects = new Map<string, { id: number; text: string }>();
  const drafts = new Map<string, number>();
  for (const doc of docs) {
    const name =
      doc.title.replace(/\s*[—–:-]\s*(ep|episode)\.?\s*\d+.*$/i, "").trim() || doc.title;
    const key = name.toLowerCase();
    let project = projects.get(key);
    if (!project) {
      const { lastInsertRowid } = db
        .prepare(`INSERT INTO projects (name) VALUES (?)`)
        .run(name);
      project = { id: Number(lastInsertRowid), text: "" };
      projects.set(key, project);
    }
    project.text += `\n${doc.raw_text}`;
    const draftKey = `${project.id}|${doc.kind}|${doc.episode_label.toLowerCase()}`;
    const draft = (drafts.get(draftKey) ?? 0) + 1;
    drafts.set(draftKey, draft);
    db.prepare(`UPDATE documents SET project_id = ?, draft = ? WHERE id = ?`).run(
      project.id,
      draft,
      doc.id,
    );
  }

  const entities = db.prepare(`SELECT id, name, type FROM entities`).all() as {
    id: number;
    name: string;
    type: string;
  }[];
  const usedIn = db.prepare(
    `SELECT DISTINCT d.project_id AS id FROM edges e
     JOIN scenes s ON s.id = e.scene_id JOIN documents d ON d.id = s.doc_id
     WHERE e.source_entity_id = ?`,
  );
  for (const entity of entities) {
    let owners = (usedIn.all(entity.id) as { id: number }[]).map((row) => row.id);
    if (owners.length === 0) {
      owners = [...projects.values()]
        .filter((project) => containsPhrase(project.text, entity.name))
        .map((project) => project.id);
    }
    if (owners.length === 0) {
      db.prepare(`DELETE FROM entities WHERE id = ?`).run(entity.id);
      continue;
    }
    const [first, ...others] = owners;
    db.prepare(`UPDATE entities SET project_id = ? WHERE id = ?`).run(first, entity.id);
    for (const projectId of others) {
      const copy = db
        .prepare(`INSERT INTO entities (project_id, name, type) VALUES (?, ?, ?)`)
        .run(projectId, entity.name, entity.type).lastInsertRowid;
      db.prepare(
        `UPDATE edges SET source_entity_id = ?
         WHERE source_entity_id = ? AND scene_id IN (
           SELECT s.id FROM scenes s JOIN documents d ON d.id = s.doc_id WHERE d.project_id = ?)`,
      ).run(copy, entity.id, projectId);
    }
  }
}
