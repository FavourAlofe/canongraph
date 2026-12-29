import OpenAI from "openai";
import { AI_UNAVAILABLE, userFacingAiError } from "./errors";

type Effort = "none" | "low";

export function hasAiKey(): boolean {
  return Boolean(process.env.AI_API_KEY?.trim());
}

export function getChatModel(): string {
  return process.env.AI_MODEL?.trim() || "gpt-6-luna";
}

export function getEmbeddingModel(): string {
  return process.env.AI_EMBEDDING_MODEL?.trim() || "text-embedding-3-small";
}

export function getAiClient(): OpenAI {
  const apiKey = process.env.AI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(AI_UNAVAILABLE.missing);
  }
  const baseURL = process.env.AI_BASE_URL?.trim();
  return new OpenAI({
    apiKey,
    ...(baseURL ? { baseURL } : {}),
  });
}

/**
 * Newer OpenAI models reject `temperature` unless reasoning is switched off,
 * and older or third-party models reject `reasoning_effort`.
 */
export function samplingParams(model: string, effort: Effort) {
  if (/^gpt-6-(luna|sol)/.test(model)) {
    return effort === "none"
      ? { reasoning_effort: "none" as const, temperature: 0.1 }
      : { reasoning_effort: effort };
  }
  if (/^(gpt-[5-9]|o\d)/.test(model)) return {};
  return { temperature: 0.1 };
}

export async function completeJson<T>(
  system: string,
  user: string,
  effort: Effort = "none",
): Promise<T> {
  try {
    const client = getAiClient();
    const model = getChatModel();
    const response = await client.chat.completions.create({
      model,
      ...samplingParams(model, effort),
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    });
    const content = response.choices[0]?.message?.content;
    if (!content) throw new Error(AI_UNAVAILABLE.generic);
    return JSON.parse(content) as T;
  } catch (error) {
    console.error("AI request failed.", error);
    throw new Error(userFacingAiError(error));
  }
}

const EMBED_BATCH = 100;

export async function embedTexts(texts: string[]): Promise<number[][] | null> {
  if (texts.length === 0) return [];
  try {
    const client = getAiClient();
    const vectors: number[][] = [];
    for (let i = 0; i < texts.length; i += EMBED_BATCH) {
      const response = await client.embeddings.create({
        model: getEmbeddingModel(),
        input: texts.slice(i, i + EMBED_BATCH).map((text) => text.slice(0, 8000)),
      });
      vectors.push(
        ...response.data
          .sort((a, b) => a.index - b.index)
          .map((item) => item.embedding),
      );
    }
    return vectors;
  } catch (error) {
    console.warn("Embedding endpoint unavailable; falling back to FTS5.", error);
    return null;
  }
}

export async function embedQuery(text: string): Promise<number[] | null> {
  const vectors = await embedTexts([text]);
  return vectors?.[0] ?? null;
}
