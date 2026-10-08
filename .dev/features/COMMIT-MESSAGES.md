# Commit Message Audit: Add Version + Concise Summary

Status: proposal only. Do NOT run until the working tree is safe (no AI training, no uncommitted work).

## Goal

For every commit in the last 1-2 weeks, rewrite the message to:

```
v<version>: <one-line summary of the diff>
```

- `<version>` = the version hard-coded in `package.json` (`"version"`) at that commit.
- Summary is generated from the commit's diff, one line, concise.
- Commits whose subject already starts with `v<digits>` are skipped.

## Constraints

- Rewrite history in place; newer commits must survive intact (same trees, new hashes).
- Never run on a dirty working tree. Never `git reset --hard`, never `git stash` as part of the run.
- Never force-push. If the range was already pushed, publish the rewrite only after the user decides how.
- Parent context stays small: diff reading is done by sub-agents.

## Lessons from the failed first attempt

- `git filter-branch --all` rewrote every ref (including `origin/main`) and, via the `HEAD`-hash lookup inside `--msg-filter`, stamped one message on all commits. `--msg-filter` runs with the OLD commit in `$GIT_COMMIT`, not `HEAD`, and hashes change mid-rewrite.
- `git rebase -i --exec` + hash lookup fails for the same reason: hashes change as the rebase replays.
- Rebasing a range with a dirty tree forced a stash, and `git reset --hard` afterwards discarded the restored changes. The audit must be run on a clean tree, and recovery must use `git stash apply`, not `reset --hard`.
- Key the mapping by **original full SHA**, and let the tooling tell you the original SHA.

## Design

Three phases: collect, generate (sub-agents), apply (script).

### Phase 0: preflight (script aborts on any failure)

1. `git status --porcelain` is empty.
2. Not in the middle of a rebase/merge.
3. Create a safety ref: `git branch backup/pre-commit-audit-$(date +%s)`.
4. Resolve range: `BASE=$(git rev-list -1 --before='14 days ago' HEAD)` (or user-supplied `--since`), commits = `git rev-list --reverse $BASE..HEAD`.

### Phase 1: collect (parent, cheap)

For each commit in the range (oldest first), emit a row to `/tmp/commit-audit/plan.tsv`:

```
<full_sha>\t<old_subject>\t<version_at_commit>\t<needs_rewrite>
```

- Version: `git show <sha>:package.json | jq -r .version` (fall back to the nearest earlier commit if absent).
- `needs_rewrite` = subject does not match `^v[0-9]+\.[0-9]+`.

### Phase 2: generate (sub-agents, parallel)

Parent spawns one sub-agent per batch (about 5 commits each, in a single message so they run concurrently). Each agent:

- Input: list of full SHAs.
- Runs `git show --stat --patch <sha>` (truncating huge diffs, e.g. `src/assets/maps/*.json`, to `--stat` only).
- Returns ONLY a JSON array: `[{"sha": "<full>", "summary": "<one line, <= 72 chars, no version prefix>"}]`.
- Style: imperative, lowercase after prefix, no trailing period, no emojis, describes what changed, not "updates files".

Parent writes results to `/tmp/commit-audit/messages.tsv` as `<full_sha>\t<version>: <summary>`. Parent validates: one line each, count matches plan, no duplicates of the same message across unrelated diffs (spot check).

### Phase 3: apply (script, one commit at a time)

Use `git rebase -i` with a `GIT_SEQUENCE_EDITOR` that rewrites the todo to `reword`, and a `GIT_EDITOR` that looks up the message by **original SHA**. Original SHA is read from the rebase state: during `reword`, `.git/rebase-merge/stopped-sha` / `done` file holds the original commit (`tail -1 .git/rebase-merge/done | awk '{print $2}'`, expanded with `git rev-parse`).

```bash
#!/usr/bin/env bash
# apply-commit-messages.sh <messages.tsv> <base-sha>
set -euo pipefail
MAP=$(realpath "$1"); BASE=$2

[ -z "$(git status --porcelain)" ] || { echo "dirty tree, abort"; exit 1; }
git branch "backup/pre-commit-audit-$(date +%s)"

cat > /tmp/commit-audit/seq-editor.sh <<'EOF'
#!/usr/bin/env bash
sed -i -E 's/^pick /reword /' "$1"
EOF

cat > /tmp/commit-audit/msg-editor.sh <<EOF
#!/usr/bin/env bash
orig=\$(git rev-parse "\$(tail -1 .git/rebase-merge/done | awk '{print \$2}')")
new=\$(awk -F'\t' -v s="\$orig" '\$1==s {print \$2}' "$MAP")
[ -n "\$new" ] && printf '%s\n' "\$new" > "\$1"
exit 0
EOF
chmod +x /tmp/commit-audit/*.sh

GIT_SEQUENCE_EDITOR=/tmp/commit-audit/seq-editor.sh \
GIT_EDITOR=/tmp/commit-audit/msg-editor.sh \
  git rebase -i "$BASE"

git log --oneline "$BASE"..HEAD
```

Notes:

- Commits not in the map keep their message (editor exits without writing).
- Because only messages change, trees are identical: verify with `git diff backup/pre-commit-audit-* HEAD` (must be empty).
- Merge commits: add `--rebase-merges` if the range contains any.
- If the rebase stops for any reason: `git rebase --abort`, then investigate. Do not resolve conflicts by hand (there should be none, since no content changes).

### Phase 4: verify

1. `git diff backup/pre-commit-audit-* HEAD` is empty.
2. `git log --format=%s $BASE..HEAD` shows every subject prefixed `v<version>:`.
3. Commit count unchanged.
4. If the range was already on `origin`, do NOT force-push; decide separately (the repo rule is fast-forward only).

## Orchestration (what the parent agent does)

1. Run Phase 0 + 1 script; read only the row count.
2. Spawn N sub-agents in one message (Phase 2); each returns a small JSON array.
3. Write `messages.tsv`, validate.
4. Show the user a before/after table for approval.
5. Run Phase 3 script, then Phase 4 checks.

## Open questions

- Exact range: "1-2 weeks" by date, or from a specific SHA?
- Format when the commit already has a conventional prefix: `v0.1.0: feat: ...` or fold it to `v0.1.0: add ...`?
- Is `package.json` the version source of truth for the whole range, or was another file/constant hard-coded earlier?
