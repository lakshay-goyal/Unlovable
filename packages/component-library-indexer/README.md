# Component library indexer

`@repo/component-library-indexer` — Loads component markdown, chunks it, creates
text embeddings, and indexes it in Qdrant for plan retrieval.

## Where to start

| Path                                           | Responsibility                                                                    |
| ---------------------------------------------- | --------------------------------------------------------------------------------- |
| `bin/ingest.ts`                                | Command-line entry point for indexing or rebuilding the corpus.                   |
| `src/pipeline/index-component-library.ts`      | indexComponentLibraryDocuments coordinates load, chunk, embed, and upsert.        |
| `src/loader/component-markdown-loader.ts`      | Loads markdown documents and derives titles and category metadata.                |
| `src/chunking/markdown-document-chunker.ts`    | Splits prose and fenced code into ordered, stable document chunks.                |
| `src/embeddings/openrouter-text-embeddings.ts` | Requests embeddings using the configured model and endpoint.                      |
| `src/vector-store/qdrant-collection-writer.ts` | Creates collections and writes embedded chunks with searchable payloads.          |
| `data/`                                        | Component example corpus; category/source paths determine stored search metadata. |

Follow the [code organization rules](../../README.md#code-organization) when
adding folders, files, functions, or classes.

## Setup and further details

Loads the markdown corpus in [`data/`](./data), sentence-chunks it, embeds the
chunks with **Gemini embeddings via OpenRouter**, and stores them in **Qdrant**
(cosine) — one collection per top-level data folder, with keyword payload
indexes for easy filtered retrieval.

## Pipeline

```
data/**/*.md → load → sentence-chunk → embed → upsert to Qdrant
```

| Stage | Module                                    | Notes                                                        |
| ----- | ----------------------------------------- | ------------------------------------------------------------ |
| load  | `src/loader/markdown-loader.ts`           | Recursive `.md` walk; folder layout read at runtime          |
| chunk | `src/chunking/sentence-chunker.ts`        | Sentence-aware; fenced code blocks preserved, not word-split |
| embed | `src/embeddings/gemini-embeddings.ts`     | Batched, OpenAI-compatible `/embeddings`                     |
| store | `src/vector-store/`                       | One cosine collection per top-level folder                   |
| run   | `src/pipeline/ingest.ts`, `bin/ingest.ts` | Orchestration + CLI                                          |

## Folder → collection mapping

`data/Components/HeroSection/1.md` becomes:

- **collection**: `unlovable_components` (top-level folder, normalized)
- **payload**: `category=Components`, `subcategory=HeroSection`, `source`,
  `fileName`, `title`, `kind` (`text`/`code`), `chunkIndex`, `content`

Keyword payload indexes on `category`, `subcategory`, `source`, `fileName`,
`kind` make filtered fetches fast. Adding new folders/sub-folders/files needs no
code changes — taxonomy is derived from the path.

## Corpus conventions

Each folder under `data/Components/` is one component type (the `subcategory`).
Retrieval returns the best-matching chunk of every type, then ranks types by
similarity × structural impact (`component-structural-impact.ts` in the plan
worker; give a new type a weight there). Codegen receives each picked document's
full source, so a document's code sets the quality bar of generated apps.

A document follows this shape:

- `# <Title> — <Subcategory> component`, then 3–4 sentences on the look and
  where it fits, and `**Best for:**`, `**Keywords:**`, `**Built with:**` lines.
  This prose is what the request embedding matches, so make it descriptive.
- `## Design notes`, `## Code` with exactly one self-contained ` ```tsx ` block,
  and `## Customization`.
- Code targets the Next.js starter (`sandbox-templates/starters/next`): only
  `react`, `next/link`, `recharts`, `lucide-react` (v1, no brand icons),
  `@/lib/utils` and existing `@/components/ui/*` files; colors only from theme
  tokens (`bg-primary/10`, `text-muted-foreground`) so a plan can retheme it; no
  extra packages, no external images; realistic copy and seed data.
- The code must type-check against the starter before it is added.

After adding or changing documents, re-index: `bun run vectordb:ingest`.

## Usage (from repo root)

```bash
bun run vectordb:up        # start Qdrant in docker
bun run vectordb:ingest    # chunk + embed + push to Qdrant (idempotent)
bun run vectordb:reingest  # drop + rebuild collections
bun run vectordb           # start Qdrant, then ingest
```

Point ids are deterministic (`sha1(source#chunkIndex)` → UUID), so re-ingesting
upserts in place rather than duplicating.

## Environment

| Variable                     | Default                        | Purpose                           |
| ---------------------------- | ------------------------------ | --------------------------------- |
| `OPENROUTER_API_KEY`         | —                              | **Required** for embeddings       |
| `OPENROUTER_EMBEDDING_MODEL` | `google/gemini-embedding-001`  | Embedding model                   |
| `EMBEDDINGS_BASE_URL`        | `https://openrouter.ai/api/v1` | OpenAI-compatible embeddings base |
| `QDRANT_URL`                 | `http://localhost:6333`        | Qdrant REST endpoint              |
| `QDRANT_API_KEY`             | —                              | Required for Qdrant Cloud only    |
| `QDRANT_COLLECTION_PREFIX`   | `unlovable_`                   | Collection name prefix            |
| `CHUNK_MAX_CHARS`            | `1200`                         | Max chars per prose chunk         |
| `CHUNK_OVERLAP_SENTENCES`    | `2`                            | Sentence overlap between chunks   |
| `INGESTION_DATA_DIR`         | `./data`                       | Override corpus location          |

Vector size is detected from the first embedding, so the collection always
matches the model's dimensionality.
