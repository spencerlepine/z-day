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
