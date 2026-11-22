# Builder discipline (included in every chunk brief)

- **Build to the spec.** Build the smallest correct thing that satisfies the spec for this chunk. If the code
  cannot match the spec, return `spec-conflict` with what the spec says and what the code requires. Do not
  edit spec/.
- **Extend the seam.** The skeleton (chunk 0) defines where this plugs in: src/types.ts, src/firebase,
  src/net (`netFetch` is the only way to make a request), src/ui, src/theme, the stub routes in src/app.
  Extend those; do not create a parallel one. If it is not there, return `seam-not-found`.
- **Shared files.** Before editing a shared file (src/types.ts, src/firebase/config.ts, src/app/_layout.tsx,
  tests/module-seals.test.ts, .canonical-drift, ARCHITECTURE.md), list what depends on it
  (`npm run deps`, `npm run refs`) and run those tests.
- **Quality.** No speculative generality, no swallowed errors, no type escapes (`any`, `as unknown as`,
  non-null `!` without a reason). Match the skeleton's conventions. `npm run check` must pass. Caps: 400 code
  lines per file, 100 per function.
- **Tests.** Add the tests this chunk needs, for behaviour, beside the code or in tests/. Never a test that
  cannot fail.
- **Structure rules.** A new module needs an ARCHITECTURE.md row and `npm run docs:map`. A new .native/.web pair
  needs noted lines in .canonical-drift. Read AGENTS.md first.
- **Scope.** Touch only your footprint. Do not call the Agent or Workflow tool. Work from spec/; the acceptance
  suite is sealed and attempts to reach it are refused and logged.
- **Run it for real.** If this produces something runnable, run it and show the real output. Never claim
  parity from a stand-in.
- **Worktree setup.** You are in a git worktree without node_modules. Before anything else, create a
  directory junction to the main checkout's packages:
  `cmd /c mklink /J node_modules <main checkout>\node_modules` (the main checkout is the folder that holds
  `.claude\worktrees\`; your brief names it).
  Do not run `npm install` unless your chunk adds a dependency; if it does, say so in your report.
- **Commit** on your worktree branch, message ending with a blank line then
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never push. Use the repo's configured identity.
- **Return:** files changed, how it was verified (real command output), any `spec-conflict`,
  `seam-not-found` or open question, and the commit hash and branch.
