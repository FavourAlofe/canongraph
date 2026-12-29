import type Database from "better-sqlite3";
import { isShortNameFor } from "./names";

type Named = { id: number; name: string };

/**
 * Scripts introduce MARA KEENE once and call her MARA afterwards. When exactly
 * one full name fits, both are joined so her timeline is in one place.
 */
export function joinShortNames(db: Database.Database, projectId: number) {
  const characters = db
    .prepare(`SELECT id, name FROM entities WHERE project_id = ? AND type = 'CHARACTER'`)
    .all(projectId) as Named[];
  for (const short of characters) {
    const matches = characters.filter((full) => isShortNameFor(short.name, full.name));
    if (matches.length === 1) moveFacts(db, short.id, matches[0].id);
  }
}

/** The world's mood has one timeline; "Smoke" or "night" are not moods. */
export function joinAtmosphere(db: Database.Database, projectId: number) {
  const moods = db
    .prepare(`SELECT id, name FROM entities WHERE project_id = ? AND type = 'ATMOSPHERE'`)
    .all(projectId) as Named[];
  const main = moods.find((mood) => mood.name === "World Atmosphere");
  if (!main) return;
  moods.filter((mood) => mood !== main).forEach((mood) => moveFacts(db, mood.id, main.id));
}

function moveFacts(db: Database.Database, from: number, to: number) {
  db.prepare(`UPDATE edges SET source_entity_id = ? WHERE source_entity_id = ?`).run(to, from);
  db.prepare(`DELETE FROM entities WHERE id = ?`).run(from);
}
