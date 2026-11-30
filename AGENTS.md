# Notes for agents

The README's **Development** section has the commands and a map of the code. This file covers what isn't obvious from either.

## Claiming and handing off GitHub issues

Workers using the shared `ericdahl-bot` login use one branch and one implementation PR per issue. The branch reserves the issue. A comment identifies the worker behind the shared login.

1. **Choose an issue.** Pick an open implementation issue using the specialty and difficulty labels. Check its comments and linked PRs for an active claim, including work started under an older branch name.
2. **Reserve the branch before editing.** Create `refs/heads/work/issue-<number>` from the current `master` in `ericdahl/realmfall`. Every worker uses that exact naming scheme. GitHub awards the claim to the worker whose create request returns `201 Created`. For a direct assignment, the dispatcher can reserve the branch and record the claim on the worker’s behalf. [GitHub’s Create a reference API](https://docs.github.com/en/rest/git/refs#create-a-reference)

   To claim with `gh`, set the shell variable `issue` to the chosen issue number and run:

   ```sh
   repo=ericdahl/realmfall
   branch="work/issue-${issue:?set issue to the chosen issue number}"
   base_sha=$(gh api "repos/$repo/git/ref/heads/master" --jq .object.sha) &&
     gh api --method POST "repos/$repo/git/refs" -f ref="refs/heads/$branch" -f sha="$base_sha"
   ```

   If the branch already exists, leave it with its owner and pick another issue. A permission or validation failure grants no claim. If the request times out, check the remote branch, issue and PR with the dispatcher before proceeding.
3. **Sign the claim.** After creation, comment on the issue with the provider, role, unique run ID and branch. Example: `Claimed by claude/companion_sim · run claude-86-01 · branch work/issue-86`. If posting fails, retry the comment on the same issue. Assigning the issue to `ericdahl-bot` is optional.
4. **Use one worktree and PR.** Work in a separate checkout or worktree. Open a draft PR from the claimed branch to `master` with `Closes #<number>` in the body. Put verification results on the PR. A second worker reviewing it signs findings with its own worker and run ID.
5. **Hand off explicitly.** When blocked, record the branch or PR, last verified result and next step on the issue. The dispatcher confirms the previous run has stopped and names its replacement in a comment. The replacement continues on the existing branch and PR. An idle branch alone does not transfer ownership.

## Releasing

Each player-visible PR ships one release. Docs, tests and internal refactors skip the release handoff.

**Dispatcher.** Assign one release agent for the repo. Feature workers can build and test unrelated issues in parallel. If two issues change the same behavior or shared interface, record which issue depends on the other before dispatching them.

**Feature worker.** On the claimed branch, add the player-facing note to `changes/<issue-number>.md` (for example, `changes/122.md`). Give it a short title and a sentence or two about what players will see. Leave version bumps and the in-game changelog to the release agent. Include any package and lockfile edits the feature itself needs. Once the code, tests and PR evidence are ready, comment `Ready for release handoff` on the draft PR and stop pushing to it. Leave auto-merge to the release agent.

**Release agent.** Finalize one PR at a time on its existing branch:

1. Acknowledge the handoff on the PR with your worker and run ID. Fetch the latest `master` and merge it into the branch. For a PR already carrying a provisional version, reuse its player-facing note and preserve all entries that shipped on `master`.
2. Choose the next release version from current `master`. Set `version` in `package.json` and both root-package version fields in `package-lock.json`, preserving dependency edits. Move the feature note to the top of `src/changelog.ts` with the version and date. Delete the consumed note file in the same commit.
3. Use `Realmfall X.Y.Z: <what changed>` for both the release commit subject and the PR title. Run `npx vitest run tests/changelog.test.ts` to check that the newest entry matches the package version and every changelog version is unique.
4. Push the finalized branch, mark the PR ready for review and enable auto-merge. Wait for it to land before numbering the next PR. If another release lands first, sync with `master` again and update the version, changelog and PR title before merging.

After merge, `.github/workflows/release.yml` tags the release, publishes the changelog notes and redeploys Pages to archive the playable version at `/vX.Y.Z/`. Retry a failed workflow run and preserve every published tag.

## Pull requests

A PR with a change a player can see (a release, per the section above) shows it, so a reviewer can judge it without checking out the branch:

- **Before and after screenshots** of each screen the change touches, taken the same way: same viewport (1280×800), same `?seed=` and URL parameters, same selections. Take "before" from `master` (a worktree of it, or the previous version under `/vX.Y.Z/`). Look at each one before posting it: in headless Chromium a WebGL view can come out blank or half-loaded.
- **Keep the images off `master`.** Commit them to `pr-images/` in one commit, delete them in the next, and push both together. Then link each image by the first commit's SHA (`https://github.com/<owner>/<repo>/raw/<sha>/pr-images/<name>.webp`) in a before/after table in the description. Pushing both at once matters: with auto-merge on, a PR can merge between two pushes and bring the images with it. Prefer WebP to keep the history small.
- **The beta link.** `.github/workflows/beta.yml` adds the PR's playable beta link (`https://<owner>.github.io/<repo>/pr/N/`) to the end of the description unless the description already has it. It runs within seconds of each push, so when you rewrite the description, read it again first and keep that line. Mention it when you ask someone to try the change.

Docs, test and refactor PRs need none of this.

## Rules the code relies on

- `src/game/` is the simulation and must not touch the DOM. Randomness goes through a seeded `Rng` (`src/game/rng.ts`), never `Math.random`, so `?seed=` and the tests stay reproducible. (`src/render/` and `src/ui/` may use `Math.random` for cosmetic things.)
- Document the editable source for each art asset. Sculpted models (the hero and creatures) are built by Blender scripts in `art/` (one GLB each in `src/assets/`): edit the script, export it as **Model artwork** in the README describes, and commit both. CI rebuilds every script and fails if a committed GLB doesn't match.
- Heroes are saved in localStorage under `realmfall.chars` (`src/ui/save.ts`). Renaming the key loses players' heroes. (Archived old versions get their own saves from a localStorage prefix that `scripts/archive.mjs` adds to their built `index.html`, not from anything in the game.) If you change the shape of `CharSave`, bump `SAVE_VERSION` in `src/game/world.ts` and migrate old saves in `loadChars`.
- The simulation runs at a fixed 20 ticks a second (`World.tick`). `World.run(seconds)` runs it as fast as it can; tests use it to play out the war.

## Testing

- `npm test` takes about a minute; most of it is a 20-minute headless realm war.
- e2e needs `npx playwright install chromium` once (or `PW_CHROMIUM=/path/to/chromium`). Specs drive the game through `window.game` (`game.world`, `game.panels`, `game.controls`). `?autostart&class=<class>&realm=<0-2>&level=<n>` skips the title screen.
- Headless Chromium renders WebGL in software at a frame or two a second, so check frame rates with `?fps` on a real machine, not in tests.
