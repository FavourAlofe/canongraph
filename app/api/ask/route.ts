import { findSavedAnswer } from "@/lib/db";
import { isDemo } from "@/lib/demo";
import { answerQuestion } from "@/lib/qa";
import { takeQuestion } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      question?: string;
      projectId?: number;
      includeUniverse?: boolean;
    };
    const question = String(body.question ?? "").trim();
    if (isDemo()) {
      const saved = findSavedAnswer(question);
      if (saved) return Response.json(saved);
      if (question.length > 300) {
        return Response.json(
          { error: "Please keep demo questions under 300 characters." },
          { status: 400 },
        );
      }
      if (question && !takeQuestion(request)) {
        return Response.json(
          { error: "The demo has reached its question limit for now. The suggested questions still work, or try again in an hour." },
          { status: 429 },
        );
      }
    }
    const result = await answerQuestion({
      question: question.slice(0, 2000),
      projectId: Number(body.projectId),
      includeUniverse: body.includeUniverse !== false,
    });
    return Response.json(result);
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Question failed." },
      { status: 400 },
    );
  }
}
