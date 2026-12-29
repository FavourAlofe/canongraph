import OpenAI from "openai";

function hasAiKey(): boolean {
  return Boolean(process.env.AI_API_KEY?.trim());
}

export const AI_UNAVAILABLE = {
  missing:
    "The continuity assistant is unavailable because no AI service is configured.",
  credentials:
    "The continuity assistant is unavailable because the AI service rejected the credentials.",
  quota:
    "The continuity assistant is unavailable because the AI account has reached its usage limit.",
  busy:
    "The continuity assistant is temporarily unavailable because the AI service is busy. Please try again in a moment.",
  generic:
    "The continuity assistant is unavailable right now. Please try again in a moment.",
} as const;

export function userFacingAiError(error: unknown): string {
  if (
    error instanceof Error &&
    error.message.startsWith("The continuity assistant")
  ) {
    return error.message;
  }
  if (!hasAiKey()) return AI_UNAVAILABLE.missing;

  const status = getStatus(error);
  const blob = errorText(error);

  if (
    status === 401 ||
    blob.includes("invalid_api_key") ||
    blob.includes("incorrect api key") ||
    blob.includes("unauthorized")
  ) {
    return AI_UNAVAILABLE.credentials;
  }

  if (
    blob.includes("insufficient_quota") ||
    blob.includes("spend_limit_exceeded") ||
    blob.includes("credit_balance_exhausted") ||
    blob.includes("no credits") ||
    blob.includes("billing") ||
    blob.includes("exceeded your current quota")
  ) {
    return AI_UNAVAILABLE.quota;
  }

  if (status === 429 || blob.includes("rate limit")) {
    return AI_UNAVAILABLE.busy;
  }

  return AI_UNAVAILABLE.generic;
}

export function isAiServiceError(error: unknown): boolean {
  if (!hasAiKey()) return true;
  if (error instanceof OpenAI.APIError) return true;
  const blob = errorText(error);
  return (
    blob.includes("ai_api_key") ||
    blob.includes("openai") ||
    blob.includes("insufficient_quota") ||
    blob.includes("credit_balance")
  );
}

function getStatus(error: unknown): number | undefined {
  if (error instanceof OpenAI.APIError) return error.status;
  if (typeof error === "object" && error && "status" in error) {
    const status = (error as { status?: unknown }).status;
    return typeof status === "number" ? status : undefined;
  }
  return undefined;
}

function errorText(error: unknown): string {
  if (error instanceof OpenAI.APIError) {
    return `${error.code ?? ""} ${error.message}`.toLowerCase();
  }
  if (error instanceof Error) return error.message.toLowerCase();
  return String(error).toLowerCase();
}
