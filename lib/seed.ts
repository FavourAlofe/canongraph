import fs from "node:fs";
import path from "node:path";
import { deleteDocument, findOrCreateProject, findSameText } from "./db";
import { ingestDocument, type IngestResult } from "./ingest";

const SAMPLE_PROJECT = "The Last Signal (sample)";

/** Order matters: the first draft of Episode 1 has to be saved before the second. */
const SAMPLES = [
  { filename: "last-signal-s01e01-draft1.fountain", episodeLabel: "S01E01", title: "The Last Signal — Ep 1 (first draft)" },
  { filename: "last-signal-s01e01.fountain", episodeLabel: "S01E01", title: "The Last Signal — Ep 1" },
  { filename: "last-signal-s01e02.fountain", episodeLabel: "S01E02", title: "The Last Signal — Ep 2" },
  { filename: "last-signal-s01e03.fountain", episodeLabel: "S01E03", title: "The Last Signal — Ep 3" },
];

/** Adds the sample as its own project. It never touches the writer's scripts. */
export async function loadSamplePilot(): Promise<{
  projectId: number;
  results: IngestResult[];
}> {
  const project = findOrCreateProject(SAMPLE_PROJECT);
  const samples = SAMPLES.map((sample) => {
    const filePath = path.join(process.cwd(), "data", "samples", sample.filename);
    const text = fs.readFileSync(filePath, "utf8").trim();
    return { ...sample, text, saved: findSameText(project.id, sample.episodeLabel, text) };
  });
  if (samples.every(({ saved }) => saved && saved.facts > 0)) {
    return { projectId: project.id, results: [] };
  }

  // Reload the whole set so the drafts keep their order.
  samples.forEach(({ saved }) => saved && deleteDocument(saved.id));
  const results: IngestResult[] = [];
  for (const { text, title, filename, episodeLabel } of samples) {
    results.push(
      await ingestDocument({ projectId: project.id, text, title, filename, episodeLabel }),
    );
  }
  return { projectId: project.id, results };
}
