import fs from "node:fs";
import path from "node:path";
import { resetCanon } from "./db";
import { ingestDocument, type IngestResult } from "./ingest";

const SAMPLES = [
  {
    filename: "last-signal-s01e01.fountain",
    episodeLabel: "S01E01",
    title: "The Last Signal — Ep 1",
  },
  {
    filename: "last-signal-s01e02.fountain",
    episodeLabel: "S01E02",
    title: "The Last Signal — Ep 2",
  },
];

export async function loadSamplePilot(): Promise<IngestResult[]> {
  resetCanon();
  const results: IngestResult[] = [];
  for (const sample of SAMPLES) {
    const filePath = path.join(process.cwd(), "data", "samples", sample.filename);
    const text = fs.readFileSync(filePath, "utf8");
    results.push(
      await ingestDocument({
        text,
        episodeLabel: sample.episodeLabel,
        filename: sample.filename,
        title: sample.title,
      }),
    );
  }
  return results;
}
