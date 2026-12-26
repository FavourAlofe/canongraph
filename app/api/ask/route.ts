import { userFacingAiError } from "@/lib/errors";
import { answerQuestion } from "@/lib/qa";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { question?: string };
    const result = await answerQuestion(body.question ?? "");
    return Response.json(result);
  } catch (error) {
    return Response.json(
      { error: userFacingAiError(error) },
      { status: 400 },
    );
  }
}
