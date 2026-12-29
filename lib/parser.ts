import type { ParsedScene } from "./types";

const INT_EXT = String.raw`(?:INT\.?\s*\/\s*EXT|EXT\.?\s*\/\s*INT|I\/E|INT|EXT|EST)`;
const DOTTED = new RegExp(String.raw`^${INT_EXT}\.\s*\S`, "i");
const UNDOTTED = new RegExp(String.raw`^${INT_EXT}\s+\S`);
/** Shooting scripts print the scene number in the margin: "12A INT. HOUSE - DAY 12A". */
const LEADING_NUMBER = /^([A-Z]{0,2}\d{1,4}[A-Z]{0,3})[.)]?\s+(?=\S)/;
/** Fountain writes it at the end: "INT. HOUSE - DAY #12A#". */
const FOUNTAIN_NUMBER = /\s*#([^#\s]+)#\s*$/;
const FORCED_HEADING = /^\.(?=[A-Z])/;
/** Act breaks are often forced headings too, but they are not scenes. */
const ACT_BREAK =
  /^(END( OF)? )?(TEASER|TAG|COLD OPEN|PROLOGUE|EPILOGUE|ACT [A-Z0-9]+|EPISODE|SHOW)$|^THE END$/;

const MARKDOWN_HEADING = /^##\s+(.+)$/;
const TITLE_PAGE_KEY =
  /^(title|credit|authors?|source|notes|draft date|date|contact|copyright|revision|format|episode)\s*:/i;
const TRANSITION = /^(FADE IN|FADE OUT|CUT TO|DISSOLVE TO|SMASH CUT TO)\b.*$/i;

/** Scene 0 holds a cold open or anything else written before the first heading. */
export const OPENING_SCENE = 0;

export function parseSceneHeading(line: string): string | null {
  let text = line.trim();
  let printed: string | null = null;

  const fountain = text.match(FOUNTAIN_NUMBER);
  if (fountain) {
    printed = fountain[1];
    text = text.replace(FOUNTAIN_NUMBER, "");
  }

  if (FORCED_HEADING.test(text) && text === text.toUpperCase()) {
    const heading = text.slice(1).trim();
    const isScene = !ACT_BREAK.test(heading) && !heading.endsWith(".");
    return isScene ? label(heading, printed) : null;
  }

  const leading = text.match(LEADING_NUMBER);
  if (leading) {
    const rest = text.slice(leading[0].length);
    if (isIntExt(rest)) {
      const number = leading[1];
      const trailing = new RegExp(String.raw`\s+${number}\.?$`);
      return label(rest.replace(trailing, ""), number);
    }
  }
  return isIntExt(text) ? label(text, printed) : null;
}

function isIntExt(text: string): boolean {
  return DOTTED.test(text) || (UNDOTTED.test(text) && text === text.toUpperCase());
}

function label(heading: string, printed: string | null): string {
  const clean = heading.replace(/\s+/g, " ").trim();
  return printed ? `#${printed} ${clean}` : clean;
}

export function detectKind(
  filename: string | null,
  text: string,
): "script" | "canon" {
  const lower = (filename ?? "").toLowerCase();
  if (lower.endsWith(".md")) return "canon";
  if (lower.endsWith(".fountain")) return "script";

  const lines = text.split(/\r?\n/);
  const hasScriptHeading = lines.some((line) => parseSceneHeading(line));
  const hasMdHeading = lines.some((line) => MARKDOWN_HEADING.test(line.trim()));
  return hasMdHeading && !hasScriptHeading ? "canon" : "script";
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

type Section = { heading: string; lines: string[] };

function splitSections(
  text: string,
  headingOf: (line: string) => string | null,
): { preamble: string[]; sections: Section[] } {
  const preamble: string[] = [];
  const sections: Section[] = [];
  for (const line of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const heading = headingOf(line);
    if (heading) sections.push({ heading, lines: [line] });
    else if (sections.length > 0) sections[sections.length - 1].lines.push(line);
    else preamble.push(line);
  }
  return { preamble, sections };
}

function splitScript(text: string, fallbackHeading: string): ParsedScene[] {
  const { preamble, sections } = splitSections(text, parseSceneHeading);
  if (sections.length === 0) return [wholeText(text, fallbackHeading)];

  const scenes = sections.map(toScene);
  const opening = openingText(preamble);
  if (opening) {
    scenes.unshift({
      sceneNumber: OPENING_SCENE,
      heading: "Opening (before the first scene heading)",
      content: opening,
    });
  }
  return scenes;
}

function splitCanon(text: string, fallbackHeading: string): ParsedScene[] {
  const { preamble, sections } = splitSections(
    text,
    (line) => line.trim().match(MARKDOWN_HEADING)?.[1].trim() ?? null,
  );
  if (sections.length === 0) return [wholeText(text, fallbackHeading)];
  if (preamble.join("").trim()) {
    sections.unshift({ heading: fallbackHeading, lines: preamble });
  }
  return sections.map(toScene);
}

function openingText(preamble: string[]): string | null {
  let lines = preamble;
  const first = lines.findIndex((line) => line.trim());
  if (first >= 0 && TITLE_PAGE_KEY.test(lines[first].trim())) {
    const end = lines.findIndex((line, index) => index > first && !line.trim());
    lines = end === -1 ? [] : lines.slice(end);
  }
  const body = lines.filter((line) => !TRANSITION.test(line.trim()));
  // Short lines alone are a title page; real action or dialogue runs longer.
  return body.some((line) => line.trim().length >= 40)
    ? body.join("\n").trim()
    : null;
}

function wholeText(text: string, heading: string): ParsedScene {
  return { sceneNumber: 1, heading, content: text.trim() };
}

function toScene(section: Section, index: number): ParsedScene {
  return {
    sceneNumber: index + 1,
    heading: section.heading,
    content: section.lines.join("\n").trim(),
  };
}
