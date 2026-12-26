import OpenAI from "openai";
import { AI_UNAVAILABLE, userFacingAiError } from "./errors";

export function hasAiKey(): boolean {
  return Boolean(process.env.AI_API_KEY?.trim());
}

export function getChatModel(): string {
  return process.env.AI_MODEL?.trim() || "gpt-4o-mini";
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

export async function completeJson<T>(
  system: string,
  user: string,
): Promise<T> {
  try {
    const client = getAiClient();
    const response = await client.chat.completions.create({
      model: getChatModel(),
      temperature: 0.1,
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
    throw new Error(userFacingAiError(error));
  }
}

export async function completeText(system: string, user: string): Promise<string> {
  try {
    const client = getAiClient();
    const response = await client.chat.completions.create({
      model: getChatModel(),
      temperature: 0.2,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    });
    const content = response.choices[0]?.message?.content?.trim();
    if (!content) throw new Error(AI_UNAVAILABLE.generic);
    return content;
  } catch (error) {
    throw new Error(userFacingAiError(error));
  }
}

export async function embedTexts(texts: string[]): Promise<number[][] | null> {
  if (texts.length === 0) return [];
  try {
    const client = getAiClient();
    const response = await client.embeddings.create({
      model: getEmbeddingModel(),
      input: texts.map((text) => text.slice(0, 8000)),
    });
    return response.data
      .sort((a, b) => a.index - b.index)
      .map((item) => item.embedding);
  } catch (error) {
    console.warn("Embedding endpoint unavailable; falling back to FTS5.", error);
    return null;
  }
}

export async function embedQuery(text: string): Promise<number[] | null> {
  const vectors = await embedTexts([text]);
  return vectors?.[0] ?? null;
}
