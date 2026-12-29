# CanonGraph — AI Film & TV Worldbuilding & Continuity Tracker

> *Upload your scripts and series canons. Ask anything about character arcs, wardrobe continuity, props, or world atmosphere—with exact Episode & Scene citations.*

## Projects, drafts and universes
- **Projects** keep each show or film separate, so characters and citations never mix.
- **Drafts:** uploading the same episode label again saves a newer draft. Answers use the newest draft unless the question mentions drafts, versions or rewrites.
- **Universes:** give two projects the same universe name and questions can search both.
- Answers also list **possible continuity errors** found in the evidence.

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
   - One-click **"Load Sample Show"** button so you can test continuity tracking immediately. It loads as its own project and leaves your scripts alone.

## Environment Variables (`.env.local`)
- `AI_API_KEY`
- `AI_BASE_URL` *(optional; supports OpenAI, xAI Grok, OpenRouter, etc.)*
- `AI_MODEL` *(e.g., `gpt-6-luna`, `grok-3-mini`, etc.)*
- `AI_EMBEDDING_MODEL` *(e.g., `text-embedding-3-small`; fallback cleanly to FTS5 keyword scoring if embedding endpoint is unavailable)*

## Run Locally
```bash
mkdir -p data
npm install
npm run dev
```

## Public demo (free, on Vercel)
The demo is read-only. It serves `demo/demo.db`, which holds only the bundled sample show. It never opens `data/canongraph.db`, and it is always on when hosted on Vercel.

1. Run `npm run dev`. In a second terminal, run `npm run demo:build`. This reads the sample show, saves answers to the suggested questions, and writes `demo/demo.db`. It stops if any other script is in the sample project.
2. Stop the dev server and run `npm run demo` to preview exactly what visitors will see.
3. Commit and push, including `demo/demo.db`.
4. Import the repo on Vercel and set `AI_API_KEY`, `AI_MODEL` and `AI_EMBEDDING_MODEL`.

Protect the budget: use a separate OpenAI project for the demo key with an enforced hard spend limit, and add a Vercel Firewall rate-limit rule on `/api/ask`. The app also limits each visitor to 10 AI questions an hour; suggested questions use saved answers and cost nothing.

## Full app
The full app keeps scripts in a local SQLite file, so it needs a Node host with a persistent disk (such as Railway). Mount a volume at `DATA_DIR`. **It has no login yet, so do not put it on a public URL.** Never commit `.env.local` or anything in `data/` except `data/samples/`.
