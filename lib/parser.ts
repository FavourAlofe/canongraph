import type { ParsedScene } from "./types";

const SCRIPT_HEADING =
  /^(?:\.(?!\.))?(?:INT\.\/EXT\.|INT\/EXT\.|INT\.\s*\/\s*EXT\.|I\/E\.|INT\.|EXT\.|EST\.)\s+\S/i;

const MARKDOWN_HEADING = /^##\s+(.+)$/;

export function detectKind(
  filename: string | null,
  text: string,
): "script" | "canon" {
  const lower = (filename ?? "").toLowerCase();
  if (lower.endsWith(".md")) return "canon";
  if (lower.endsWith(".fountain")) return "script";

  const lines = text.split(/\r?\n/);
  const scriptHeadings = lines.filter((line) => SCRIPT_HEADING.test(line.trim())).length;
  const mdHeadings = lines.filter((line) => MARKDOWN_HEADING.test(line.trim())).length;
  if (mdHeadings > 0 && scriptHeadings === 0) return "canon";
  return "script";
}

export function splitDocument(
  text: string,
  kind: "script" | "canon",
  fallbackHeading: string,
): ParsedScene[] {
  return kind === "canon"
    ? splitCanon(text, fallbackHeading)
    : splitScript(text, fallbackHeading);
}

function splitScript(text: string, fallbackHeading: string): ParsedScene[] {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  const scenes: ParsedScene[] = [];
  let current: { heading: string; lines: string[] } | null = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (SCRIPT_HEADING.test(trimmed)) {
      if (current) scenes.push(toScene(scenes.length + 1, current));
      current = { heading: cleanHeading(trimmed), lines: [line] };
      continue;
    }
    if (current) current.lines.push(line);
  }
  if (current) scenes.push(toScene(scenes.length + 1, current));

  if (scenes.length === 0) {
    return [
      {
        sceneNumber: 1,
        heading: fallbackHeading,
        content: text.trim(),
      },
    ];
  }
  return scenes;
}

function splitCanon(text: string, fallbackHeading: string): ParsedScene[] {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  const scenes: ParsedScene[] = [];
  let current: { heading: string; lines: string[] } | null = null;
  const preamble: string[] = [];

  for (const line of lines) {
    const match = line.trim().match(MARKDOWN_HEADING);
    if (match) {
      if (current) scenes.push(toScene(scenes.length + 1, current));
      current = { heading: match[1].trim(), lines: [line] };
      continue;
    }
    if (current) current.lines.push(line);
    else preamble.push(line);
  }
  if (current) scenes.push(toScene(scenes.length + 1, current));

  if (scenes.length === 0) {
    return [
      {
        sceneNumber: 1,
        heading: fallbackHeading,
        content: text.trim(),
      },
    ];
  }

  if (preamble.join("").trim()) {
    scenes.unshift({
      sceneNumber: 1,
      heading: fallbackHeading,
      content: preamble.join("\n").trim(),
    });
    return scenes.map((scene, index) => ({ ...scene, sceneNumber: index + 1 }));
  }

  return scenes;
}

function toScene(
  sceneNumber: number,
  current: { heading: string; lines: string[] },
): ParsedScene {
  return {
    sceneNumber,
    heading: current.heading,
    content: current.lines.join("\n").trim(),
  };
}

function cleanHeading(heading: string): string {
  return heading.replace(/^\./, "").replace(/\s+/g, " ").trim();
}
