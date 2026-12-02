# UT Registration Plus

![UTRP Social Preview](images/UTRP_Social-Preview_Prod.svg)

![Chrome Web Store](https://img.shields.io/chrome-web-store/v/hboadpjkoaieogjimneceaahlppnipaa)
![Downloads](https://img.shields.io/chrome-web-store/d/hboadpjkoaieogjimneceaahlppnipaa)
![License](https://img.shields.io/github/license/Longhorn-Developers/UT-Registration-Plus)

**UT Registration Plus (UTRP)** streamlines the process of registering for classes at UT Austin by reducing the chaos of juggling multiple tabs like Rate My Professor, Google Sheets, and the UT Course Schedule. With UTRP, you can simplify class selection and schedule management. We've all been there. 20 tabs of Rate My Professor, Google Spreadsheet, and the UT Course Schedule open and you still don't know what classes to take.

## Demo

![UTRP v2 Demo](images/UTRP-Demo.gif)

## Features

- **Quick Access to Class Info**: For each class in the UT Course Schedule, UTRP provides a "breakdown" popup with direct links to RateMyProfessor, Course Evaluation Surveys (CES), and past syllabi.
- **Prerequisite & Restriction Highlights**: Displays course descriptions with highlighted details on prerequisites, restrictions, and other important info.
- **Grade Distribution Graphs**: View an aggregate and semester-specific graph of grade distributions for each course.
- **Saved Courses List**: Easily add courses to a list and view them in the extension popup. Copy unique numbers with a single click.
- **Conflict Detection**: Automatically highlights and strikes out courses that conflict with your saved courses in the UT Course Catalog.
- **Weekly Schedule View**: Displays your saved courses in a weekly schedule format for easier planning.
- **Multiple Schedule Support**: Create multiple schedules to plan for different registration scenarios.
- **And much more!**

## Toolchain

- Node v24 (LTS)
- TypeScript v7.x
- Vite v8.x
- pnpm v10.x
- UnoCSS
- Biome
- Storybook
- Figma
- Semantic-Release
- Custom Messaging & Storage Wrappers

## VSCode Extensions

We recommend using the following VSCode extensions to improve your development experience:

- **[Biome](https://marketplace.visualstudio.com/items?itemName=biomejs.biome)**: Linting and formatting
- **[Tailwind CSS IntelliSense](https://marketplace.visualstudio.com/items?itemName=bradlc.vscode-tailwindcss)**: For Tailwind CSS class autocomplete and IntelliSense.
- **[UnoCSS](https://marketplace.visualstudio.com/items?itemName=antfu.unocss)**: For better support with UnoCSS utilities.

## Contributing

Contributions are welcome and encouraged! To get started:

1. **Fork** the repository.
2. **Create a new branch**: `git checkout -b feature/your-feature`.
3. **Make changes** and ensure your code passes linting and formatting checks: `pnpm run lint` and `pnpm run format`.
4. **Commit your changes** following the [Conventional Commits](#conventional-commits--branch-naming-convention) specification.
5. **Push** your branch: `git push origin feature/your-feature`.
6. **Open a Pull Request**.

For significant changes, it’s recommended to open an issue first to discuss the proposed updates.

## Development

### Getting Started

1. Clone this repository: `git clone https://github.com/Longhorn-Developers/UT-Registration-Plus.git`
2. Install the required tooling. This project uses the Node.js version specified in `.nvmrc` and `pnpm` for dependency management.

<details open>
<summary>Preferred: use <a href="https://moonrepo.dev/docs/proto/install">proto</a></summary>

Install `proto`, then let it provision the correct Node.js and `pnpm` versions for this repo:

```bash
proto install
pnpm install
```

</details>

<details>
<summary>Alternative: use <a href="https://github.com/nvm-sh/nvm">nvm</a></summary>

Install and use the Node.js version from `.nvmrc`:

```bash
nvm install
nvm use
```

Then install `pnpm` by following the official install instructions at [pnpm.io/installation](https://pnpm.io/installation), or with npm after `nvm use`:

```bash
npm install --global pnpm@10.33.0
pnpm install
```

_Note: Installing the wrong Node.js version can lead to setup and build errors._

</details>

Once set up, the extension can be built to the `dist/chrome/` directory (or `dist/firefox/` for the Firefox target) using the following methods:

### Development Builds

- Run the Chrome development server:
    ```bash
    pnpm dev
    ```

- Run the Firefox development server:
    ```bash
    pnpm dev:firefox
    ```

### Production Builds

- To generate production builds:
    ```bash
    pnpm build
    ```

### Firefox Builds

The same codebase builds a Firefox add-on for Firefox 140 or later. Set `BROWSER_TARGET=firefox`, or use the shortcuts:

```bash
pnpm dev:firefox          # development server for Firefox
pnpm build:firefox        # production build to dist/firefox/
pnpm build:watch:firefox  # development build with file watching
pnpm lint:firefox         # validate the build with Mozilla's web-ext linter
pnpm zip:firefox          # Create a Firefox ZIP
```

For AMO submission, use `node scripts/build-firefox-review.mjs` as described in
[the Firefox reviewer build instructions](README.firefox-review.md). It runs the
same Firefox build and lint commands with fixed build metadata, then packages
the add-on for a matching source submission.

<details>
<summary>Beta Builds</summary>

Use `BETA=true pnpm build` to generate a beta build.

</details>

### Tests

- Unit tests (logic, runs in Node): `pnpm test`
- Behavior tests (core user flows, runs in a real Chromium browser in both light and dark mode): `pnpm test:storybook`. The first time, install the browser with `pnpm exec playwright install chromium`.

Behavior tests are Storybook stories with a `play` function and the `behavior` tag, kept in `src/stories/behavior/` with one file per feature (Quick Add, the calendar sidebar, custom blocks, ...). See `src/stories/behavior/quickAdd.stories.tsx` for an example. When adding one:

- **Cover a core flow, not edge cases.** Test the main things users do (e.g. Quick Add finds a course, the schedule plus button works). Edge cases stay in PR review.
- **Find elements the way a user does**, by role and visible name (`queryByRole('button', { name: 'Add Course' })`), never by layout or CSS classes, so redesigns don't break tests that still describe working behavior. Extension UI lives in shadow roots, so use the helpers in `src/stories/testing/shadowQueries.ts`.
- **Put each test in its feature's file**, not a component's, since one flow often crosses several components. A redesign of one feature then only touches that feature's file.
- **Never hit the network.** Fake the background script's answers with `mockBackground` from `src/stories/testing/backgroundMock.ts`.

## Loading the Extension Manually

To load the extension manually in Chrome:

1. Open `chrome://extensions`.
2. Enable 'Developer Mode'.
3. Click 'Load unpacked'.
4. Navigate to the `dist/chrome/` directory and select it.

To load the extension manually in Firefox:

1. Open `about:debugging#/runtime/this-firefox`.
2. Click 'Load Temporary Add-on…'.
3. Select `dist/firefox/manifest.json`.

Temporary add-ons are removed when Firefox restarts. Click 'Reload' on the same page after rebuilding.

## Bug Reporting

If you encounter bugs or issues, please report them in the [Issues](https://github.com/Longhorn-Developers/UT-Registration-Plus/issues) section, including:

- A clear, descriptive title
- Steps to reproduce the issue
- Expected behavior
- Screenshots or logs (if applicable)

We aim to address issues promptly.

## Conventional Commits & Branch Naming Convention

We follow the **Conventional Commits** specification for commit messages. This ensures a consistent commit history and enables automated versioning and changelog generation.

### Commit Messages

Follow this structure for commit messages:

```
<type>(<scope>): <subject>
```

Where:

- **type**: One of the following:
    - `feat`: A new feature
    - `fix`: A bug fix
    - `docs`: Documentation updates
    - `style`: Code formatting changes (whitespace, semicolons, etc.)
    - `refactor`: Code restructuring (without adding features or fixing bugs)
    - `test`: Adding or modifying tests
    - `chore`: Maintenance tasks or build process changes

Example:

```
feat(auth): add login functionality
fix(ui): align buttons in navbar
```

### Branch Naming

Branch names should follow the format:

```
<type>/<short-description>
```

Examples:

- `feat/user-login`
- `fix/navbar-layout`
- `docs/update-readme`

## License

This project is licensed under the MIT License. See the [LICENSE](./LICENSE.md) for more details.

## Code of Conduct

We maintain a strict code of conduct. By contributing, you agree to adhere to the rules outlined in [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md).

## Acknowledgements

Special thanks to the developers and contributors behind these amazing tools and libraries:

- [chrome-extension-toolkit](https://github.com/sghsri/chrome-extension-toolkit)
- [UT_Grade_Parser](https://github.com/doprz/UT_Grade_Parser)
- [eslint-plugin-import-essentials](https://github.com/doprz/eslint-plugin-import-essentials)
- [UT Registration Plus v1.2.2.7](https://github.com/Longhorn-Developers/UT-Registration-Plus/tree/legacy) by @sghsri
- [UT Registration Planner](https://github.com/doprz/UT-Registration-Planner) by @doprz
- [Figma Designs](https://www.figma.com/design/8tsCay2FRqctrdcZ3r9Ahw/UTRP) by @IsaDavRod
- [Longhorn Developers](https://github.com/Longhorn-Developers) - established in 2024
- The UTRP devs, beta testers, and all supporters of the project!

## Activity

![UT-Registration-Plus Activity](https://repobeats.axiom.co/api/embed/47930fa3916ac1b475cd63a05948c449eb5ad502.svg "UT-Registration-Plus Repobeats analytics image")

## Star History

<a href="https://star-history.com/#Longhorn-Developers/UT-Registration-Plus&Date">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=Longhorn-Developers/UT-Registration-Plus&type=Date&theme=dark" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=Longhorn-Developers/UT-Registration-Plus&type=Date" />
   <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=Longhorn-Developers/UT-Registration-Plus&type=Date" />
 </picture>
</a>

## Contributors

<a href="https://github.com/Longhorn-Developers/UT-Registration-Plus/graphs/contributors">
<img src="https://contrib.rocks/image?repo=Longhorn-Developers/UT-Registration-Plus&columns=24&max=480" />
</a>
