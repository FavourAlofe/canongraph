import { blockInDemo } from "@/lib/demo";
import { loadSamplePilot } from "@/lib/seed";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST() {
  const blocked = blockInDemo();
  if (blocked) return blocked;

  try {
    return Response.json(await loadSamplePilot());
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Seed failed." },
      { status: 400 },
    );
  }
}
