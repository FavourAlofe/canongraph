import { loadSamplePilot } from "@/lib/seed";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST() {
  try {
    const results = await loadSamplePilot();
    return Response.json({ results });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Seed failed." },
      { status: 400 },
    );
  }
}
