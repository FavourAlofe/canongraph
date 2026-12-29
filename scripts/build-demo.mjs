// Builds demo/demo.db, the only data the public demo can see.
// Start the app with `npm run dev`, then run `npm run demo:build`.
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

const APP = process.env.CANONGRAPH_URL || "http://localhost:3000";
const DATA_DIR = process.env.DATA_DIR || "data";
const SAMPLES_DIR = path.join("data", "samples");
const OUTPUT = path.join("demo", "demo.db");
const DEMO_NAME = "The Last Signal";

async function call(route, body) {
  let res;
  try {
    res = await fetch(`${APP}${route}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body ?? {}),
    });
  } catch {
    throw new Error(`Can't reach the app at ${APP}. Run \`npm run dev\` in another terminal first.`);
  }
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}

function onlySamples(db, projectId) {
  const samples = fs
    .readdirSync(SAMPLES_DIR)
    .filter((file) => file.endsWith(".fountain"))
    .map((file) => fs.readFileSync(path.join(SAMPLES_DIR, file), "utf8").trim());
  const docs = db.prepare("SELECT title, raw_text FROM documents WHERE project_id = ?").all(projectId);
  const others = docs.filter((doc) => !samples.includes(doc.raw_text));
  if (others.length > 0) {
    throw new Error(
      `Stopped: the sample project also contains ${others.map((doc) => doc.title).join(", ")}. Delete it from that project so it isn't published.`,
    );
  }
  if (docs.length !== samples.length) {
    throw new Error("The sample project is incomplete. Click Load Sample Show in the app, then try again.");
  }
}

function copyRows(from, to, table, where, projectId) {
  const rows = from.prepare(`SELECT * FROM ${table} WHERE ${where}`).all(projectId);
  if (rows.length === 0) throw new Error(`Nothing to copy from ${table}.`);
  const columns = Object.keys(rows[0]);
  const insert = to.prepare(
    `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${columns.map((name) => `@${name}`).join(", ")})`,
  );
  rows.forEach((row) => insert.run(row));
  return rows;
}

async function main() {
  console.log("Reading the sample show (the first time takes a minute)...");
  const { projectId, results } = await call("/api/seed");
  const warning = results.find((result) => result.warning)?.warning;
  if (warning) throw new Error(warning);

  const source = new Database(path.join(DATA_DIR, "canongraph.db"), { readonly: true });
  onlySamples(source, projectId);

  const answers = [];
  for (const question of JSON.parse(fs.readFileSync("lib/demo-prompts.json", "utf8"))) {
    const response = await call("/api/ask", { question, projectId, includeUniverse: false });
    answers.push({ question, response: { ...response, projectNames: [DEMO_NAME] } });
    console.log(`\nQ: ${question}\nA: ${response.answer}`);
    response.issues.forEach((item) => console.log(`   Continuity error: ${item.issue}`));
  }

  fs.mkdirSync(path.dirname(OUTPUT), { recursive: true });
  const draft = `${OUTPUT}.new`;
  fs.writeFileSync(draft, "");
  const demo = new Database(draft);
  demo.pragma("journal_mode = DELETE");
  const tables = source
    .prepare(
      `SELECT sql FROM sqlite_master WHERE sql IS NOT NULL
       AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'scenes_fts_%'
       ORDER BY type = 'index'`,
    )
    .all();
  demo.transaction(() => {
    tables.forEach(({ sql }) => demo.exec(sql));
    demo.exec("CREATE TABLE saved_answers (question TEXT PRIMARY KEY, response_json TEXT NOT NULL)");
    const docs = "SELECT id FROM documents WHERE project_id = ?";
    copyRows(source, demo, "projects", "id = ?", projectId);
    demo.prepare("UPDATE projects SET name = ?, universe = NULL").run(DEMO_NAME);
    copyRows(source, demo, "documents", "project_id = ?", projectId);
    const scenes = copyRows(source, demo, "scenes", `doc_id IN (${docs})`, projectId);
    copyRows(source, demo, "entities", "project_id = ?", projectId);
    copyRows(source, demo, "edges", `scene_id IN (SELECT id FROM scenes WHERE doc_id IN (${docs}))`, projectId);
    const index = demo.prepare(
      "INSERT INTO scenes_fts (rowid, heading, content, episode_label) VALUES (?, ?, ?, ?)",
    );
    scenes.forEach((s) => index.run(s.id, s.heading, s.content, s.episode_label));
    const save = demo.prepare("INSERT INTO saved_answers VALUES (?, ?)");
    answers.forEach((item) => save.run(item.question, JSON.stringify(item.response)));
  })();
  demo.close();
  source.close();
  fs.renameSync(draft, OUTPUT);
  console.log(`\nSaved ${OUTPUT}. It contains only the sample show. Check the answers above, then try \`npm run demo\`.`);
}

main().catch((error) => {
  console.error(`\n${error.message}`);
  process.exitCode = 1;
});
