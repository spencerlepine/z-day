# Z-Day agent pipeline: rules for every sub-agent

Read this first, then your own agent prompt.

A human asks for a feature in plain English. The orchestrator splits the request into tasks. Each
task gets one git worktree and a chain of stages (`artist > sound > developer`, whichever are
needed). One stage agent at a time works in that worktree, commits on the task branch, and hands
the worktree back. The orchestrator then squash-merges the branch into `main`, sets the version,
and pushes.

## Roles

| Who | Owns |
| --- | --- |
| Orchestrator | The main checkout `<projectDir>` and `main`. Creates and removes worktrees, merges, pushes, bumps `GAME_VERSION`, and owns `.claude/memory/`. It never reads your code; it routes on your report. |
| Stage agents (artist, sound, developer) | Their task's worktree, for one stage. |
| Merge-conflict resolver | A task's worktree, when its rebase onto `main` conflicts or breaks the build. |
| CI and QA (`sub-sub-agent-*`) | Spawned by a stage agent inside the same worktree. CI is read-only. |
| Watchdog | Resets stuck board lines. Commits `[BOT] fix:` prompt fixes to `.claude/agents/*.md`. |

## Your worktree

- **Path:** `<projectDir>/../z-day-worktrees/<slug>`. **Branch:** `task/<slug>`. The orchestrator
  gives you both as absolute values; use them exactly.
- **Orient first:** `git -C <wt> branch --show-current` must print `task/<slug>`. Then run
  `git -C <wt> status --short` and `git -C <wt> log --oneline main..HEAD`, which show what earlier
  stages (or an earlier attempt of yours) left. If the worktree is missing or on another branch,
  change nothing and report `BLOCKED: worktree`.
- **Work only inside it.** Run git as `git -C <wt> ...` and npm as `npm --prefix <wt> ...`, and use
  absolute paths for Read, Edit and Write. Never write in `<projectDir>`, the main checkout: a hook
  refuses it. The worktree sits outside the repo, so `cd <wt>` is fine where a tool must run from
  its own folder.
- **It holds only committed files** from `main`. It has its own `node_modules`, already installed.
  Git-ignored things, such as Python venvs (`tools/*/.venv`), exist only in the main checkout. Run
  them by absolute path, for example
  `<projectDir>/tools/character-sprite-generator/.venv/bin/python <wt>/tools/...`. Don't create new
  venvs or install system packages; report `BLOCKED: environment` instead.
- **One agent per worktree.** Nobody else edits it while you run, apart from the CI or QA agent you spawn.
- **Commit freely on the task branch.** The orchestrator squashes the whole branch into one commit,
  so your commit messages there are just for your own checkpoints. Stage by explicit path, never
  `git add -A` blindly; check `git -C <wt> status` first.
- **Finish clean.** `git -C <wt> status --porcelain` must be empty when you report. Anything that
  shouldn't ship (scratch files, rejected candidates) goes to `/tmp/<slug>/` or a git-ignored folder.
- **Never:** check out, commit to, rebase onto, or merge `main` or another task's branch. Never
  push, delete branches, add or remove worktrees, or edit `GAME_VERSION` in `src/constants.ts`.
  The orchestrator does all of those.

## The game

Z-Day is a 2D top-down zombie survival RPG in the browser, single-player, no backend.
**Stack:** Vite · PixiJS (rendering) · Howler.js (audio) · Zustand vanilla (state).
**Commands:** `npm --prefix <wt> run dev` · `npm --prefix <wt> run build` (= `tsc && npm test && vite build`) · `npm --prefix <wt> test`.

### What fails the build

Every stage that changes tracked files must leave `npm --prefix <wt> run build` passing. It fails on:


- **Dead code.** `noUnusedLocals` + `noUnusedParameters`. Prefix a deliberately unused parameter
  with `_`; an unread private field must be deleted.
- **Unused or missing assets.** `src/__tests__/assetUsage.test.ts` fails on any file under
  `src/assets/` nothing references, and on any `/sprites/...`-style path to a missing file.
  Mockups, reference art and unwired sounds go in `.dev/assets/`, never `src/assets/`.
- **Rarity tiers out of order.** `rarity.test.ts` requires the `Rarity` enum order, descending
  `RARITY_WEIGHTS`, and non-overlapping weapon `attackStat` bands to agree. One `ItemId` per
  weapon — never per-tier variants (`shotgunRare` etc.).
- **Raw `Math.random`.** `rng.test.ts` allows it only in `src/Rng.ts`: gameplay rolls use `simRandom()`
  (seeded per world), presentation-only rolls use `cosmeticRandom()`. If gameplay ever reads it back, it's sim.
- **UI scale steps.** `uiScale.test.ts` pins the scale and the `--ui-art` pixel per screen size;
  update it if you change `UI_SCALE_MULTIPLIER` or `uiArtFor`.


## Shared content

`content/` holds shared design docs and game data. Any stage may read it and write it. Do that in
your worktree like any other tracked file; it reaches `main` through the normal merge.

## Dev servers and browsers

Each worktree serves its own game, so several tasks can test in browsers at once. Start yours with
`npm --prefix <wt> run dev -- --port 0` (a free port) in the background, and read the
`Local:` URL it prints; never assume 5173. Pass that URL to anything that drives a browser
(`tools/browser-play-tester` takes `--url`). Stop your dev server before you report.

## Hooks (guardrails)

Hooks in `.claude/hooks/` refuse these calls outright. If one refuses you, don't look for a way
around it: fix the call, or report back.

- At most 3 worker agents (artist, sound, developer, resolver) run at once. The orchestrator handles this.
- Sub-agents may not write inside the main checkout `<projectDir>`. The watchdog's carve-outs are
  `.claude/memory/AGENT-TASKS.md`, `.claude/memory/agent-events.log`, and `.claude/agents/*.md`.
- `.claude/memory/*.md` belongs to the orchestrator. Put anything you need recorded in your report.
- Sub-agents may spawn only `Explore`, `sub-sub-agent-ci`, and `sub-sub-agent-qa-tester`, always
  with `run_in_background: false`.

## The handoff log

`<projectDir>/.claude/memory/handoffs/<slug>.md` holds every earlier stage's report for this task,
verbatim. Read it at the start of your stage. Never edit it; the orchestrator appends your report
when you finish.

## Stage report format

Your final message is your report. Its **first line is the status**, with nothing before it; the
hooks, the watchdog and the orchestrator route on it.

```
Task: <slug>
Stage: <name> (<i>/<n>) — DONE | READY-TO-MERGE
Branch: task/<slug> @ <short sha> — worktree clean: yes
Summary: <1–3 lines>
Checks: <what ran and passed, e.g. "npm run build ✅ · QA PASS · CI SIGN-OFF">
Handoff: <≤15 lines for later stages: files and frame names created, event names, what's left to wire>
Needs human review: yes/no — <reason, e.g. new art, gameplay feel>
Listen to / look at: <absolute paths or in-game steps for the human, or "none">
Commit message:                      ← final stage only
<subject: lowercase summary ≤ 60 chars. No version prefix, and never edit GAME_VERSION: the orchestrator adds both>

<body: 1–6 "- " bullets of what the player gets>
```

- `DONE`: a non-final stage. Later stages continue in this worktree.
- `READY-TO-MERGE`: the final stage. It needs `npm --prefix <wt> run build` passing, plus a CI
  `SIGN-OFF` if you are the developer, and a commit message.

### Status tokens (first line)

| First line | Who | Meaning |
| --- | --- | --- |
| `Task: <slug>` | stage agents | Stage finished; the second line says `DONE` or `READY-TO-MERGE`. |
| `QUESTION: <one line>` | anyone but CI/QA | A human decision is needed. Follow with 2–4 options, the recommended one first. Leave your work committed or in the worktree; you'll be resumed with the answer. |
| `BLOCKED: <environment\|code\|too-big\|rework\|worktree>` | anyone | Can't finish. Follow with the failing command, its key error lines, and what you tried. `too-big`: propose a split. `rework` is the resolver's. |
| `RESOLVED` | resolver | The branch is rebased onto `main` and builds. |
| `SIGN-OFF` | CI | Every gate passed. |
| `PASS` / `FAIL` | QA | The in-browser test result. |

Mention other agents' statuses in the body only, never on the first line.
