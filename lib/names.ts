import type { EntityRow } from "./types";

/** Pronouns and placeholders the AI sometimes returns as if they were names. */
const JUNK_NAMES = new Set([
  "he", "she", "they", "them", "him", "her", "it", "we", "you", "i", "me", "us",
  "someone", "somebody", "everyone", "everybody", "anyone", "nobody", "no one",
  "unknown", "character", "characters", "n/a", "none",
]);

const STOPWORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "been", "but", "by", "did", "do",
  "does", "for", "from", "had", "has", "have", "he", "her", "him", "his", "how",
  "i", "in", "is", "it", "its", "of", "on", "or", "s", "she", "still", "that",
  "the", "their", "them", "then", "there", "they", "this", "to", "was", "were",
  "what", "when", "where", "which", "who", "whom", "whose", "why", "will",
  "with", "you", "your",
]);

/** Words too common to identify an entity when they are only part of its name. */
const GENERIC_PARTS = new Set([
  "man", "woman", "boy", "girl", "guy", "old", "young", "voice", "unknown",
  "commander", "captain", "director", "detective", "doctor", "officer", "agent",
  "teacher", "strict", "scared", "guard", "president", "king", "queen",
  "room", "house", "office", "street", "road", "car", "deck", "building",
  "hallway", "door", "station", "school", "department", "residence",
]);

/** Titles that can come before the name people actually use. */
const TITLES = new Set([
  "commander", "captain", "director", "detective", "doctor", "dr", "officer",
  "agent", "president", "king", "queen", "mr", "mrs", "ms", "sir", "professor",
]);

export function tokenize(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}

export function keywords(text: string): string[] {
  return [...new Set(tokenize(text))].filter(
    (token) => token.length > 1 && !STOPWORDS.has(token),
  );
}

export function isJunkName(name: string): boolean {
  return JUNK_NAMES.has(name.trim().toLowerCase());
}

/** True when `phrase` appears in `text` as whole words, in order. */
export function containsPhrase(text: string, phrase: string): boolean {
  const needle = tokenize(phrase);
  if (needle.length === 0) return false;
  return ` ${tokenize(text).join(" ")} `.includes(` ${needle.join(" ")} `);
}

export function detectEntities<T extends EntityRow>(
  question: string,
  entities: T[],
): T[] {
  const asked = new Set(tokenize(question));
  return entities.filter((entity) => {
    if (entity.name.trim().length < 2 || isJunkName(entity.name)) return false;
    const parts = tokenize(entity.name).filter((part) => part !== "the");
    if (parts.length === 0) return false;
    if (containsPhrase(question, parts.join(" "))) return true;

    // "Mara" should find MARA KEENE, and "compass" should find BRASS COMPASS.
    const usable = (part: string) =>
      part.length > 2 &&
      !STOPWORDS.has(part) &&
      !GENERIC_PARTS.has(part) &&
      asked.has(part);
    if (entity.type === "CHARACTER" || entity.type === "FACTION") {
      return parts.some(usable);
    }
    return usable(parts[parts.length - 1]);
  });
}

/** MARA is short for MARA KEENE, and VOSS for COMMANDER VOSS. */
export function isShortNameFor(short: string, full: string): boolean {
  const [name, ...extra] = tokenize(short);
  if (!name || extra.length > 0 || name.length < 3 || GENERIC_PARTS.has(name)) return false;
  // Anything beyond letters and spaces is a different thing: "MARA'S MOTHER", "MARA - 18".
  if (!/^[\p{L}\s]+$/u.test(full)) return false;
  const parts = tokenize(full);
  if (parts.length < 2 || parts.length > 3) return false;
  const [first, ...rest] = parts;
  if (TITLES.has(first)) return rest.length === 1 && rest[0] === name;
  return (
    first === name && rest.every((part) => !GENERIC_PARTS.has(part) && !STOPWORDS.has(part))
  );
}

/** Most questions are about the current script; some are about its history. */
export function asksAboutDrafts(question: string): boolean {
  return /\b(drafts?|versions?|revisions?|revised|rewrites?|rewrote|rewritten|originally)\b/i.test(
    question,
  );
}
