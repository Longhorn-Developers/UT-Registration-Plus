# Contributing to UT Registration Plus

Thanks for helping improve UTRP. Please read our [Code of Conduct](CODE_OF_CONDUCT.md) before participating.

## Keep pull requests concise

Give each PR one clear purpose that you can describe in a sentence. A calendar fix may need changes to the UI, shared schedule logic, and tests. Keep those together so reviewers can follow and verify the fix.

- Limit formatting to the code you change and save unrelated renames or cleanup for a separate PR.
- Split refactors from behavior changes when each can be reviewed and tested independently.
- For larger changes, use the tracking issue to outline a series of focused PRs that each leave the extension working.
- If those PRs depend on each other and all branches are in the same repository, you can use [`gh stack`](https://github.com/github/gh-stack). If you’re contributing from a fork, link the related PRs and note which should merge first.

## Contribution licensing

Contributions to UTRP are licensed under the repository's [MIT License](LICENSE.md). Only submit material you have the right to contribute. If your PR includes third-party material, check that its license permits inclusion and preserve any required notices or attribution.

## Set up locally

Fork and clone the repository. Follow the [development setup](README.md#getting-started) to install the project's Node.js and pnpm versions, then run `pnpm install`.

| Browser | Development command | Load the extension |
| --- | --- | --- |
| Chrome | `pnpm dev` | Select `dist/chrome/` under **Load unpacked** in `chrome://extensions`. |
| Firefox v140+ | `pnpm dev:firefox` | Select `dist/firefox/manifest.json` under **Load Temporary Add-on** in `about:debugging#/runtime/this-firefox`. |

Use `pnpm build` or `pnpm build:firefox` to check a production build. See the [browser loading instructions](README.md#loading-the-extension-manually) for details.

## Key Files

| Path | Details |
| --- | --- |
| [`src/manifest.ts`](src/manifest.ts) | Browser permissions and extension entry points. |
| [`src/pages/`](src/pages/) | Entry points for the popup, calendar, options, UT Course Schedule content scripts, and background code. |
| [`src/views/components/`](src/views/components/) | React UI components, including the calendar sidebar and course cells. |
| [`src/lib/chrome-extension-toolkit/`](src/lib/chrome-extension-toolkit/) | Shared messaging and storage wrappers. Follow the existing patterns when adding messages or changing saved data. |
| [`src/stories/behavior/`](src/stories/behavior/) | Browser tests for core user flows. |

## Code style

Follow the surrounding TypeScript, React, and UnoCSS patterns. Use Biome for linting and formatting. Explain any new browser or host permissions in the PR description.

## Testing

```sh
pnpm check
pnpm dependencies:check
pnpm check-types
pnpm test --run
```
On the first run, install Chromium with `pnpm exec playwright install chromium`. For changes to a core user flow, run `pnpm test:storybook`. See the [behavior testing conventions](README.md#tests) for where to add coverage and how to mock extension messages.

Test the affected flow in the extension as well. For example, reproduce a course catalog fix on the affected catalog page, or check that a schedule change survives a reload. Include the browser and the steps you ran in the PR description. It is highly recommended to test the change in both Chrome and Firefox browsers.

## Open a pull request

PR authors must join the [UTRP Discord](https://discord.gg/7pQDBGdmb7) before opening a pull request and keep access to both Discord and GitHub throughout review. Most PR discussion happens in Discord. Some comments, including reviews of specific files and lines, happen on GitHub. It is important to be accessible on both.

1. Create a branch from `main` using `<type>/<short-description>`, such as `fix/calendar-course-conflicts`.
2. Use [Conventional Commits](README.md#conventional-commits--branch-naming-convention) for commit messages and the PR title, such as `fix(calendar): show course conflicts`.
3. Push to your fork and open a PR against `Longhorn-Developers/UT-Registration-Plus:main`.
4. Explain what changed and why, link the related issue if there is one, and describe how you verified the change. Add before and after screenshots (and screen recordings, if applicable) for visible changes.

To report a bug, use the [bug reporting instructions](README.md#bug-reporting).
