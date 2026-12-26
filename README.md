# CanonGraph — AI Film & TV Worldbuilding & Continuity Tracker

> *Upload your scripts and series canons. Ask anything about character arcs, wardrobe continuity, props, or world atmosphere—with exact Episode & Scene citations.*

## MVP Scope & Features
1. **Script & Canon Ingestion (`/upload`):**
   - Upload `.fountain`, `.txt`, or `.md` files (or paste text) with an Episode/Doc label (e.g., `S01E01`, `Series Canon`).
   - Automatic scene splitter (`INT.` / `EXT.` / `INT./EXT.` for scripts; `##` headings for canons).
   - **AI Extraction Pass (per scene):** Extracts structured JSON for:
     - **Entities:** Characters, Costumes/Wardrobe, Props, Locations, Factions.
     - **Timeline Edges:** `(Entity) —[WORE | SAID | DID | HELD | STATE_CHANGE]→ (Detail)` anchored to `(Episode, Scene)`.
     - **Atmosphere Snapshot:** Public mood / political or emotional atmosphere at the end of the scene.
2. **Hybrid RAG + Knowledge Graph Q&A (`/`):**
   - Query analyzer detects entity names + keywords.
   - Pulls chronological **Entity Graph edges** (exact facts: wardrobe, props, actions, mood shifts) + **Top-K Hybrid RAG scene chunks** (`SQLite FTS5` + embedding cosine similarity).
   - Responds strictly from retrieved evidence with clickable `[S01E02 • Sc 4]` source cards.
   - Sample quick-prompts: *"What was [Character] wearing last episode?"*, *"What is the atmosphere of the population after [Event]?"*
3. **Canon Explorer (`/explorer`):**
   - Filterable directory of Characters, Costumes, Locations, and World Atmosphere cards.
   - Click any entity to see its chronological **Continuity Timeline** across episodes.
4. **Demo Project Seed:**
   - One-click **"Load Sample Sci-Fi Pilot (Ep 1 & Ep 2)"** button so you can test continuity tracking immediately.

## Environment Variables (`.env.local`)
- `AI_API_KEY`
- `AI_BASE_URL` *(optional; supports OpenAI, xAI Grok, OpenRouter, etc.)*
- `AI_MODEL` *(e.g., `gpt-4o-mini`, `grok-3-mini`, etc.)*
- `AI_EMBEDDING_MODEL` *(e.g., `text-embedding-3-small`; fallback cleanly to FTS5 keyword scoring if embedding endpoint is unavailable)*

## Run Locally
```bash
mkdir -p data
npm install
npm run dev
```

## Deploy
CanonGraph stores the canon in a local SQLite file, so it needs a Node host with a persistent disk (Railway, Render, Fly.io, or a VPS). Serverless hosts such as Vercel will not keep uploaded scripts.

Set `AI_API_KEY`, `AI_MODEL`, `AI_EMBEDDING_MODEL`, and optionally `AI_BASE_URL` and `DATA_DIR`. Mount a volume at `DATA_DIR` (default `./data`). Do not commit `.env.local`. A public demo should use a spending-capped API key, because anyone who can open the site can trigger extraction.
