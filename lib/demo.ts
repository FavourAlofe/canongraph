/**
 * The public demo is read-only and serves only the bundled sample show.
 * It is always on when hosted on Vercel, which cannot keep uploaded scripts,
 * so forgetting a setting can never expose uploads there.
 */
export function isDemo(): boolean {
  return process.env.DEMO_MODE === "1" || process.env.VERCEL === "1";
}

/** Call first in every route that changes data. */
export function blockInDemo(): Response | null {
  if (!isDemo()) return null;
  return Response.json(
    { error: "This is a read-only demo, so scripts can't be added or changed here." },
    { status: 403 },
  );
}
