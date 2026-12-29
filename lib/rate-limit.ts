const WINDOW_MS = 60 * 60 * 1000;
const PER_VISITOR = 10;
const PER_SERVER = 100;

type Counter = { count: number; resetAt: number };
const visitors = new Map<string, Counter>();
let everyone: Counter = { count: 0, resetAt: 0 };

/**
 * Counts one AI question. Counts live in memory, so each server instance keeps
 * its own; the spending limit on the AI account is the real ceiling.
 */
export function takeQuestion(request: Request, now = Date.now()): boolean {
  if (now >= everyone.resetAt) {
    everyone = { count: 0, resetAt: now + WINDOW_MS };
    for (const [key, counter] of visitors) {
      if (now >= counter.resetAt) visitors.delete(key);
    }
  }
  const visitor = visitorKey(request);
  let own = visitors.get(visitor);
  if (!own || now >= own.resetAt) {
    own = { count: 0, resetAt: now + WINDOW_MS };
    visitors.set(visitor, own);
  }
  if (own.count >= PER_VISITOR || everyone.count >= PER_SERVER) return false;
  own.count += 1;
  everyone.count += 1;
  return true;
}

function visitorKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0].trim();
  return forwarded || request.headers.get("x-real-ip") || "unknown";
}
