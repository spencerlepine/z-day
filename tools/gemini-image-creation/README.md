# Image Generation

Generates one pixel art image via Gemini using your real Chrome profile.

## Setup

```bash
# Install dependencies
npm install

# Close Chrome completely before running (Chrome locks the profile directory)
```

## Usage

```bash
node gemini-image.mjs "<prompt>" [output-name]
```

## Examples

```bash
# Saved as output/output.png
node gemini-image.mjs "16x16 pixel art wire cutters on a neon green background"

# Saved as output/wire-cutters.png
node gemini-image.mjs "16x16 pixel art wire cutters on a neon green background" wire-cutters
```

The neon green background is stripped to transparency before saving, so ask for one in the prompt.
