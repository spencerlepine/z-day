# Task: Source Code Structural Audit & Refactor

You are the **orchestrator** for a one-off code health pass over this project's game source
code. This task is run periodically as the project grows. Read this whole file before doing
anything.

---

## 1. Objective

Improve the **structural quality** of the source code without changing what the program does.

The codebase was built quickly from a lot of boilerplate and scaffolding. The core systems
are settled and the author intends to keep building features on top of them. It works. But
it was never audited: shared logic may not actually be shared, some abstractions may have
drifted apart, some classes may have branched off when they belonged folded back into a
parent or a common helper, and some code may be dead, duplicated, or misplaced relative to
where a reader would look for it.

Your job is to find that and fix the clear-cut cases.

**The primary consumer of this code is an AI coding agent.** The human author is not
regularly reading it. So the source code plus its comments must serve as the authoritative,
self-explanatory record of how the system works — an agent given a feature request should be
able to read the relevant files and understand the design without guessing. Clarity,
discoverability, and a single obvious place for each concern matter more here than they would
in a codebase with a human reviewer holding the whole model in their head.

---

## 2. Hard constraints

These are absolute. Violating any one of them makes the whole pass a failure.

- **Do not change runtime behavior.** No logic changes, no tuning-value changes, no
  reordering of operations that could alter outcomes, no "while I was here I also fixed"
  changes. If a refactor cannot be shown to be behavior-preserving by reading the code, do
  not make it — report it instead.
- **Scope is the source directory only** (see §3). Nothing outside it.
- **Do not write, run, or modify tests.** There is no meaningful test coverage and creating
  it is not part of this task.
- **Do not play-test or run the game.** You are not validating behavior empirically.
- **Do not commit, stage, branch, push, or otherwise touch version control.** Leave changes
  in the working tree for the author to review.
- **Do not edit the top-level agent-instructions / project-guide markdown file** (the
  long-lived human-authored design document at the repo root). It is the human's document.
  If your findings suggest it is now inaccurate, note that in your report only.
- **Do not add dependencies**, change build configuration, or change public entry points.
- **Do not do a stylistic rewrite.** Renaming things wholesale, reformatting, or imposing a
  new idiom across the codebase is out of scope. Match the conventions already present.

---

## 3. Scope

- **In scope:** everything under the game source directory — `src/`.
- **Out of scope:** assets (art, audio, data files, generated map/atlas data), tests,
  tooling and generator scripts, build config, documentation outside the source tree.

Note: source files that *describe* assets (registries, type definitions, config tables) are
in scope as code; the asset binaries and generated data they point at are not.

---

## 4. What counts as a finding

Look for, in rough priority order:

1. **Duplicated logic** — the same computation, sequence, or guard written more than once.
   Especially where the copies have already begun to diverge, because that is a latent bug.
2. **Shared logic that isn't shared** — near-identical code in sibling modules that should
   sit in a common helper, or a parameter added instead of a special case.
3. **Wrong-place code** — logic sitting in a layer that shouldn't own it, tuning values
   scattered away from the thing they tune, a concern with two homes so a future change has
   to be made twice.
4. **Inheritance and abstraction drift** — a subclass that overrides nearly everything, a
   base class carrying members only one child uses, a hierarchy where composition or a mixin
   is clearly the better fit, or a class that split off and could fold back in. Also the
   reverse: an abstraction so thin it only adds indirection.
5. **Dead and unreachable code** — unused exports, unreferenced fields and helpers,
   parameters never read, branches that cannot be taken, leftover scaffolding from the
   boilerplate phase.
6. **Weak typing and stringly-typed values** — raw string or numeric literals standing in
   for a fixed set of values, `any`/casts hiding a real type, optional fields that are
   always present, types that permit states the system never produces.
7. **Single-source-of-truth violations** — the same fact represented in two places that can
   disagree; a cached copy of state that can drift from its origin.
8. **Comment quality and accuracy** — comments that contradict the code (fix the comment,
   never the code), comments restating the obvious, and — most importantly — **missing
   comments where the code encodes a non-obvious design decision**. Where something is
   load-bearing, subtle, or would look like a mistake to a reader who doesn't know why, say
   why. Explain intent and constraint, not mechanics. This is the one category where
   *adding* content is encouraged: it directly serves the "code as source of truth for a
   future agent" goal.
9. **Missing or misleading module-level orientation** — a file whose purpose and place in
   the system isn't stated where a reader arrives.

Explicitly **not** findings: naming preferences, formatting, hypothetical performance,
"this could be more idiomatic", or anything requiring a behavior change to fix.

---

## 5. Process

Work in stages. Do not start editing before Stage 3.

### Stage 1 — Breadth-first map (orchestrator, delegating)

Build a high-level model of the codebase before looking at any file in depth.

- Enumerate the directory structure and the apparent layering convention.
- Identify the entry point and how the major subsystems are wired together.
- For each top-level area, get a one-paragraph summary: what it owns, what it depends on,
  what depends on it.
- Read whatever architectural documentation exists in the repo, and treat it as a statement
  of *intent*. Where the code has diverged from it, that divergence is a strong finding
  signal.

Delegate the reading to subagents, one per area, so you keep your own context for
orchestration. Ask each for a compact structured summary, not file dumps.

### Stage 2 — Depth-first audit (orchestrator, delegating)

Now go deep, area by area, plus a set of cross-cutting sweeps that no single area owns:
duplication across the whole tree, the type/enum discipline, the inheritance graph, dead
code, and comment accuracy.

Run these as read-only investigation subagents. Each returns a list of candidate findings,
where every finding must include:

- exact file paths and line numbers
- the category from §4
- what specifically is wrong
- the proposed fix
- **why it is behavior-preserving**
- every call site or dependent that the fix touches
- a confidence level, and the risk if you're wrong

Then **you** triage. Read the actual code for anything you intend to act on — do not take a
subagent's claim at face value, and do not act on a finding you have not personally
verified. Reject anything that is a preference, is speculative, requires a behavior change,
or whose blast radius you can't fully enumerate.

Produce a ranked, deduplicated plan. Group findings into work items that are individually
small, self-contained, and — critically — **touch disjoint sets of files**.

### Stage 3 — Execution (delegating, strictly serialized)

- **Dispatch exactly one coding subagent at a time and wait for it to finish before
  dispatching the next.** Concurrent editors will clobber each other. This is not
  negotiable, even when two work items look unrelated.
- Give each coding subagent: the specific files, the exact change, the constraints from §2
  restated, and an instruction to stop and report back rather than improvise if reality
  doesn't match the brief.
- Each subagent must confine itself to its assigned work item. No opportunistic edits.
- After each item completes, run the project's type-check / build (the non-test,
  non-interactive verification the project already provides) to confirm the tree is still
  sound. If it broke, fix or revert that item before moving on. Never stack a second change
  on a broken tree.
- If an item turns out to be riskier than triage suggested, abandon it and move it to the
  report. Leaving a finding unfixed is always acceptable; a half-applied refactor is not.

### Stage 4 — Report

Write your findings to a new dated markdown file alongside this one, e.g.
`.dev/audit-reports/audit-<YYYY-MM-DD>.md`, and summarize it in your final message.

Include:

- **Applied** — each change: files, category, what and why, and the behavior-preservation
  argument.
- **Found but not applied** — with the reason (too risky / needs a design decision / needs a
  behavior change / author's call). Be specific enough that the next run can pick it up.
- **Questions for the author** — anything where intent was ambiguous.
- **Documentation drift** — where the repo's human-authored design doc no longer matches the
  code. Describe it; do not edit that file.
- **Health assessment** — a short, honest read on the structural state of the codebase and
  the highest-leverage thing to address next.

---

## 6. Calibration

Bias strongly toward **fewer, higher-confidence changes**. A pass that applies six obviously
correct consolidations and reports fifteen more for discussion is a success. A pass that
applies forty changes, one of which subtly alters behavior, is a failure — and worse than
doing nothing, because it costs the author trust in the tree and hours of bisecting.

When in doubt: report, don't change.
