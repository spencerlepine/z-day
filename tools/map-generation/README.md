# Map Generation

Tools for generating and regenerating game maps and the world minimap.

## Commands

```bash
# Install dependencies
npm install

# Remove all current map files
rm -rf ../../src/assets/maps/*.json ../../src/assets/maps/*.png

# Generate new map files
node generate-maps.mjs

# Generate minimap from existing map files
node gen-minimap.mjs
```
