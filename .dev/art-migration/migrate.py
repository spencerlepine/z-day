"""Moves content/art-v1 files to content/art-v2 per .dev/art-v1-to-v2-mapping.json, one batch at a time.

    python3 .dev/art-migration/migrate.py move items/armor items/tools   # move + rewrite references
    npx vitest run src/__tests__/assetUsage.test.ts                       # verify
    python3 .dev/art-migration/migrate.py mark items/armor items/tools   # mark the checklist COMPLETE

Arguments are v1 path prefixes (relative to content/art-v1). Only plain moves (string destinations) and
deletes are handled here; split and merge entries need their tool rebuilt and are skipped.

`move` git-mvs each file and rewrites every reference to it across the repo, in both forms the repo
uses: the served URL (`/sprites/<old>` -> `/art/<new>`) and the repo path (`content/art-v1/<old>` ->
`content/art-v2/<new>`). A moved JSON that names a renamed sibling by bare file name is updated too.
Generators in .claude/tools that build the path from parts (`'items', category`) are not rewritten
here: update them by hand in the same batch.
"""
import json
import re
import subprocess
import sys
from pathlib import Path, PurePosixPath

ROOT = Path(__file__).resolve().parents[2]
V1, V2 = 'content/art-v1', 'content/art-v2'
OLD_URL, NEW_URL = '/sprites/', '/art/'
MAPPING = ROOT / '.dev' / 'art-v1-to-v2-mapping.json'
CHECKLIST = ROOT / '.dev' / 'old-art-checklist.json'
# Records of the migration itself, and history, are never rewritten.
SKIP = {'.dev/old-art-checklist.json', '.dev/art-v1-to-v2-mapping.json', '.dev/TASK-DONE.md'}
# Folders never rewritten: the legacy v1 map generator is not maintained.
SKIP_DIRS = ('.dev/seed-map-generator/',)
TEXT_EXTS = {'.ts', '.tsx', '.js', '.mjs', '.cjs', '.json', '.css', '.html', '.md', '.txt', '.yaml', '.yml',
             '.py', '.sh', '.model', '.toml'}


def git(*args) -> str:
    return subprocess.run(['git', *args], cwd=ROOT, check=True, capture_output=True, text=True).stdout


def selected(moves: dict, prefixes: list[str]) -> dict:
    return {k: v for k, v in moves.items()
            if any(k == p or k.startswith(p.rstrip('/') + '/') for p in prefixes)
            and (isinstance(v, str) or (isinstance(v, dict) and 'delete' in v))}


def text_files() -> list[Path]:
    names = git('ls-files', '-z').split('\0') + git('ls-files', '-z', '--others', '--exclude-standard').split('\0')
    return [ROOT / n for n in sorted(set(names))
            if n and n not in SKIP and not n.startswith(SKIP_DIRS) and Path(n).suffix in TEXT_EXTS
            and (ROOT / n).is_file()]


def move(prefixes: list[str]) -> None:
    moves = json.loads(MAPPING.read_text())['moves']
    batch = selected(moves, prefixes)
    if not batch:
        sys.exit(f'nothing to move under {prefixes}')
    tracked = set(git('ls-files', V1).splitlines())

    renames: dict[str, str] = {}
    deleted = 0
    for old, dest in batch.items():
        src = ROOT / V1 / old
        if not src.exists():
            continue  # already moved by an earlier run
        if isinstance(dest, dict):  # delete
            git('rm', '-q', f'{V1}/{old}') if f'{V1}/{old}' in tracked else src.unlink()
            deleted += 1
            continue
        dst = ROOT / V2 / dest
        if dst.exists():
            sys.exit(f'refusing to overwrite {V2}/{dest}')
        dst.parent.mkdir(parents=True, exist_ok=True)
        if f'{V1}/{old}' in tracked:
            git('mv', f'{V1}/{old}', f'{V2}/{dest}')
        else:
            src.rename(dst)
        renames[old] = dest

    # Rewrite references: longest paths first so `a/b.png` never eats part of `a/b.png.json`.
    pairs = {}
    for old, new in renames.items():
        pairs[f'{OLD_URL}{old}'] = f'{NEW_URL}{new}'
        pairs[f'{V1}/{old}'] = f'{V2}/{new}'
    # A folder reference (`sprite: '/art/world/shared/mounted-weapons/mounted-50cal/'`) follows its folder when
    # the whole v1 folder emptied into one v2 folder in this batch.
    by_dir: dict[str, set[str]] = {}
    for old, new in renames.items():
        by_dir.setdefault(str(PurePosixPath(old).parent), set()).add(str(PurePosixPath(new).parent))
    for old_dir, new_dirs in by_dir.items():
        if len(new_dirs) == 1 and not any((ROOT / V1 / old_dir).rglob('*.*')):
            new_dir = next(iter(new_dirs))
            pairs[f'{OLD_URL}{old_dir}/'] = f'{NEW_URL}{new_dir}/'
            pairs[f'{V1}/{old_dir}/'] = f'{V2}/{new_dir}/'
    pattern = re.compile('|'.join(re.escape(k) for k in sorted(pairs, key=len, reverse=True)) + r'(?![\w.-])')
    changed = 0
    for f in text_files():
        try:
            text = f.read_text()
        except UnicodeDecodeError:
            continue
        new_text = pattern.sub(lambda m: pairs[m.group(0)], text)
        if new_text != text:
            f.write_text(new_text)
            changed += 1

    # A moved JSON naming a sibling by bare file name (`"image": "fences.png"`) follows that sibling.
    for old, new in renames.items():
        if not old.endswith('.json'):
            continue
        f = ROOT / V2 / new
        text = f.read_text()
        for sib_old, sib_new in renames.items():
            if PurePosixPath(sib_old).parent == PurePosixPath(old).parent:
                rel = PurePosixPath(sib_new).relative_to(PurePosixPath(new).parent) \
                    if PurePosixPath(sib_new).is_relative_to(PurePosixPath(new).parent) else f'/art/{sib_new}'
                text = text.replace(f'"{PurePosixPath(sib_old).name}"', f'"{rel}"')
        f.write_text(text)

    print(f'moved {len(renames)}, deleted {deleted}, rewrote references in {changed} files')


def mark(prefixes: list[str]) -> None:
    moves = json.loads(MAPPING.read_text())['moves']
    checklist = json.loads(CHECKLIST.read_text())
    done = 0
    for old, dest in selected(moves, prefixes).items():
        landed = isinstance(dest, dict) or (ROOT / V2 / dest).exists()
        if (ROOT / V1 / old).exists() or not landed:
            continue
        node = checklist
        *dirs, leaf = old.split('/')
        for d in dirs:
            node = node.get(d, {})
        if leaf in node:
            node[leaf] = 'COMPLETE'
            done += 1
    CHECKLIST.write_text(json.dumps(checklist, indent=2) + '\n')
    print(f'marked {done} COMPLETE')


if __name__ == '__main__':
    cmd, *prefixes = sys.argv[1:]
    {'move': move, 'mark': mark}[cmd](prefixes)
