# Agent Design

How AI executor agents (Vibe or any coding agent) work on this repo. The
project is built phase by phase; one agent prompt per phase.

## Principles

1. **Inspect before editing.** Every phase starts with a Step 0 report: list
   the repo files, confirm what exists, and never overwrite unasked. If a
   prerequisite is missing, stop and report before scaffolding.
2. **One phase at a time.** Do not start the next phase until the current one
   is green and the user has run the tests personally.
3. **The plan is a draft, not a spec.** Draft code in prompts is unverified.
   The executor must apply the listed fixes and report anything it changed or
   was unsure about.
4. **Report only what you actually ran.** No claimed passes. If a command
   could not be run (for example no Node available), say so explicitly.
5. **Minimal blast radius.** Never touch anything outside the phase's file
   list and test config. No refactors of unrelated code.

## Hard rules agents must enforce

- Invalid input is flagged or rejected, never clamped, rounded or defaulted.
- `src/core/` has zero DOM, React or Preact imports.
- Every parser/writer change ships with tests.
- Writers warn on every dropped field; parsers flag inferred state instead of
  guessing.
- No secrets in code or repo; no new dependencies without approval (vitest
  aside in early phases).
- EARTH_RADIUS_NM stays 3440.065 with the spherical-approximation comment.

## Phase contract

Each phase prompt contains: goal, Step 0 inspection list, files to create,
fixes to any draft code, constraints, an acceptance check (exact commands and
expected outcomes), and a required final report format:

> Files created, tests added, commands run with real results, anything changed
> or uncertain.

## Review loop (per phase)

1. Execute the phase.
2. Code review across architecture, code quality, edge cases, security,
   performance, error handling, consistency; findings classed Critical /
   Major / Minor.
3. Fix every finding.
4. Tests: write, run, fix until green.
5. Quick final second-pass review.
6. Phase summary; then immediately start the next phase only if the user has
   pre-authorized continuous execution.

## Verification fallbacks

When a full toolchain is unavailable (for example a mobile session without
Node), the agent must:

- verify pure logic by executing the exact production code in a TypeScript
  sandbox with the same assertions as the vitest suite, and
- clearly list which commands remain for the user to run
  (`npx vitest run`, `npx tsc --noEmit`, `npm run build`).

## Commit strategy

One commit per phase with a `Phases N-M:` prefix message. Rollback for any
phase is `git revert <phase commit>`. From Phase 2 onward, prefer a branch
plus PR so each phase can be reviewed in GitHub.
