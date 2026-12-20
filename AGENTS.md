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

Every change a player can notice is a release. Docs, tests and refactors are not.

1. Bump `version` in `package.json` and in both places in `package-lock.json`.
2. Add an entry to the top of `src/changelog.ts` (`tests/changelog.test.ts` fails if it doesn't match `package.json`). Players read it in game: say what they will see, in plain sentences, not what changed in the code.
3. Commit subject: `Realmfall X.Y.Z: <what changed>`, and the same PR title. If `master` moves on and the PR has to take a newer version, bump the files and retitle the PR to match; the release workflow also finds the version in the merge commit, which carries the PR title.
4. Once it's on `master`, which deploys to GitHub Pages, `.github/workflows/release.yml` tags the last commit of the PR that brought in the release commit with `vX.Y.Z` and creates a GitHub release from the changelog notes. `scripts/release-plan.mjs` decides what to tag: every release commit the push brought in that has a changelog entry and no tag, oldest first, so a PR stacked on another releases both, each at its own code. Don't do this by hand; if a run fails, re-run it. A version a run missed (it merged while Actions was down, say) is released by running the workflow by hand with its `versions` input, e.g. `0.114.0 0.105.0`; it isn't marked as the latest release. After releasing it runs the Pages deploy again, which adds the new tag to the archive of playable versions (`scripts/archive.mjs`, served at `/vX.Y.Z/`). Tags are built as they are, so never move or re-create a published tag. Each open PR from this repo is also deployed as a playable beta at `/pr/N/`; put that link in the PR description when asking someone to try it. It only releases the version in `package.json`, so put one release in each PR.

## Pull requests

A PR with a change a player can see (a release, per the section above) shows it, so a reviewer can judge it without checking out the branch:

- **Before and after screenshots** of each screen the change touches, taken the same way: same viewport (1280×800), same `?seed=` and URL parameters, same selections. Take "before" from `master` (a worktree of it, or the previous version under `/vX.Y.Z/`). Look at each one before posting it: in headless Chromium a WebGL view can come out blank or half-loaded.
- **Art PRs** also show before and after shots from `lineup.html` with the same set and view, alongside the in-game screenshots. See the README's **Development** section.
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
- When a test drives the browser (`navigator.webdriver`), `src/main.ts` draws the world only once every second and a half, and tops the simulation up to the wall clock. The page then has time to answer the test, and game time passes at its real rate instead of an eighth of it. The scene is still brought up to date every frame, so a spec may read `game.renderer` at once; only the pixels can be a second and a half old. A spec that compares pixels of something that has just changed waits for them: `await page.waitForTimeout(2000)`.
- Wait for what a spec checks with a web-first assertion (`await expect(locator).toHaveText(...)`) or `expect.poll`, which retry for up to 15 s, never a fixed `waitForTimeout` followed by one look: CI runners are several times slower than a desktop. The war goes on while a spec runs, so a spec about a fight or the log stops it or the passers-by first, and checks the world's records rather than the last line of the log. On CI a failing spec runs once more; one that passes only then is reported as flaky, so fix it.
- Sound tests render offline takes from a fixed random seed (`renderTake` in `src/ui/audio.ts`), so a take comes out the same every run, to rounding, and two takes that start alike stay alike.
