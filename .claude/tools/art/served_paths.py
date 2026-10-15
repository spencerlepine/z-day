"""Where the game's art lives on disk, for the art generators. Mirrors content/servedPaths.ts.

The game serves its art at a URL prefix (content/art at /art/).
A sheet's `image` is such a URL, so a tool turns it back into a file through `served_file`, and never
builds a ground sheet's path itself: content/art/world/tilesets.json is the ground registry, and its
entry for a terrain names the one file that terrain's sheet lives in, whatever v2 folder that is
(world/outdoor/biome/terrain, world/indoor/interior-floors, world/shared/water, ...).

    sys.path.insert(0, <repo>/.claude/tools/art)
    from served_paths import ground_sheet, served_url
    Image.open(ground_sheet("grass"))
"""
import json
import subprocess
from pathlib import Path

# The repo root from git, not a fixed number of `..`, so a tool can live at any depth.
REPO = Path(subprocess.run(["git", "rev-parse", "--show-toplevel"], cwd=Path(__file__).parent,
                           capture_output=True, text=True, check=True).stdout.strip())
PUBLIC_DIR = "src/assets"
# URL prefix -> repo folder, as SPRITE_MOUNTS in content/servedPaths.ts.
SPRITE_MOUNTS = (("/art/", "content/art"), ("/audio/", "content/audio"))
ART_ROOT = REPO / "content" / "art"
TILESETS = ART_ROOT / "world" / "tilesets.json"


def served_file(url: str) -> Path:
    """The file a served URL (`/art/world/x.png`, `/maps/z.json`) reads from."""
    for prefix, folder in SPRITE_MOUNTS:
        if url.startswith(prefix):
            return REPO / folder / url[len(prefix):]
    return REPO / PUBLIC_DIR / url.lstrip("/")


def served_url(path: Path) -> str:
    """The URL the game serves a file under a sprite tree at (the inverse of `served_file`)."""
    rel = Path(path).resolve().relative_to(REPO).as_posix()
    for prefix, folder in SPRITE_MOUNTS:
        if rel.startswith(folder + "/"):
            return prefix + rel[len(folder) + 1:]
    raise ValueError(f"{rel} is not under a sprite tree")


def tilesets() -> list[dict]:
    """Every ground tileset entry in the registry."""
    return json.loads(TILESETS.read_text())["tilesets"]


def ground_sheet(name: str) -> Path:
    """The PNG a registered ground terrain's sheet ships as (`grass` -> .../biome/terrain/grass.png)."""
    for entry in tilesets():
        if entry["name"] == name:
            return served_file(entry["image"])
    raise KeyError(f"{name}: no entry in {TILESETS.relative_to(REPO)}")


def ground_frames(name: str) -> Path:
    """The animation frames sheet of an animated terrain (`water` -> .../shared/water/water-frames.png)."""
    for entry in tilesets():
        if entry["name"] == name and entry.get("animations"):
            return served_file(entry["animations"]["image"])
    raise KeyError(f"{name}: no animated entry in {TILESETS.relative_to(REPO)}")


# Where tile object sheets live, as OBJECT_SHEET_DIRS in content/servedPaths.ts: anywhere under content/art's
# world/. A tool finds a sheet by name in these, never by a fixed folder.
OBJECT_SHEET_DIRS = (ART_ROOT / "world",)
_sheet_index: dict[str, Path] | None = None


def object_sheet(name: str) -> Path:
    """The JSON of the object sheet named `name` (`ledges` -> .../world/shared/cliffs-ledges/ledges.json)."""
    global _sheet_index
    if _sheet_index is None or not _sheet_index.get(name, Path()).exists():
        _sheet_index = {p.stem: p for d in OBJECT_SHEET_DIRS for p in sorted(d.rglob("*.json"))
                        if p.name != "sprite-placeholder.json"}
    if name not in _sheet_index:
        raise KeyError(f"{name}: no object sheet in {', '.join(str(d.relative_to(REPO)) for d in OBJECT_SHEET_DIRS)}")
    return _sheet_index[name]


def object_sheet_png(name: str) -> Path:
    """The PNG an object sheet draws from: its JSON's `image`, which may be relative to the JSON."""
    sheet = object_sheet(name)
    image = json.loads(sheet.read_text())["image"]
    return served_file(image) if image.startswith("/") else sheet.parent / image
