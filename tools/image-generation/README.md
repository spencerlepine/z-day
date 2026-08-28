# Image Generation

Generates pixel art images via Gemini using your real Chrome profile.

## Setup

```bash
# Install dependencies
npm install

# Close Chrome completely before running (Chrome locks the profile directory)
```

## Usage

```bash
node gemini-image.mjs <prompt-file.md> [output-name]
```

## Examples

```bash
# Output named after the prompt file
node gemini-image.mjs prompts/wire-cutters.md

# Output with a custom name
node gemini-image.mjs prompts/wire-cutters.md wire-cutters-v2
```

Generated images are saved to `output/<name>.png`.

## Batch: filling in placeholder item sprites

Three steps, each re-runnable. An item is "pending" while its per-item JSON under
`src/assets/sprites/items/` still points at the shared `16x16-placeholder-image-sprite.png`.

```bash
node build-item-queue.mjs        # 1. scan the registry + sprite JSONs -> item-queue.json
node batch-items.mjs             # 2. generate art for every PENDING entry
node install-item-sprites.mjs    # 3. copy into src/assets/, rewrite the JSON, mark the registry
```

`item-queue.json` is the progress ledger: `PENDING` -> `GENERATED` -> `INSTALLED`, rewritten after
every item so an interrupted run loses nothing. A generation that fails stays `PENDING`, so
re-running step 2 retries exactly the ones that did not land.

Prompts come from `PROMPT-TEMPLATE-ITEM.md`, with `[OBJECT]` replaced by the item's registry name
and description. The template's `[IF MILITARY: ...]` clause is included for `GUNS` / `THROWABLE`
items plus the `MILITARY_SPRITES` allowlist at the top of `batch-items.mjs`.

Useful flags:

```bash
node batch-items.mjs --limit 3   # smoke test the pipeline on a few items
node batch-items.mjs rope        # regenerate specific sprites, whatever their status
```

**Image quota.** Gemini caps image generations. When it is hit, the reply is text rather than art;
the generator detects this, exits 2, and the batch stops instead of burning a minute per remaining
item. Re-run step 2 once the limit resets.
