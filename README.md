# theme-tools

Shared dev tooling for Bright Themes' Ghost themes:

- **`zip`**: build, gscan, and zip the theme into `dist/`, with one list of files that never ship
- **`release`**: bump the version, stamp it into `default.hbs`, zip, run the quality checks, commit `vX.Y.Z` and push
- **`quality`**: smoke checks, accessibility (axe, WCAG 2.2 AA, light and dark), HTML validation, Lighthouse and a size budget, on a throwaway Ghost with the theme's demo content
- **Reusable GitHub workflows** for CI, releases and deploys

None of it goes into a theme zip: `theme-tools.json` and `quality-results/` are excluded. A theme's `package.json` and `package-lock.json` do ship (buyers rebuild with them), so they only gain theme-tools and gscan. The quality checks' own dependencies (Playwright, Lighthouse, axe, html-validate, about 270 MB) install into theme-tools' `quality/` folder on the first `setup` or `quality` run, from `quality/package-lock.json`.

## Set up a theme

```bash
npm install github:brightthemes/theme-tools#main
npx theme-tools setup
```

(`setup` installs the quality checks' dependencies and Chromium, once per machine and theme-tools version.)

Then, in the theme's `package.json`:

```json
"scripts": {
  "test": "theme-tools test",
  "test:quality": "theme-tools quality",
  "zip": "theme-tools zip",
  "stamp": "theme-tools stamp",
  "release": "theme-tools release"
}
```

Add `quality-results` to `.gitignore`, and `gscan` can come out of the theme's dependencies (theme-tools brings it).

The workflows, in the theme's `.github/workflows/`:

```yaml
# ci.yml
name: CI
on:
  pull_request:
    # ready_for_review: the quality checks skip drafts and run when a draft is marked ready
    types: [opened, synchronize, reopened, ready_for_review]
permissions:
  contents: write
  pull-requests: write
jobs:
  ci:
    uses: brightthemes/theme-tools/.github/workflows/theme-ci.yml@main
    # with:
    #   quality: false   # until the theme has demo/content.json
```

```yaml
# release.yml
name: Release
on:
  push:
    branches: [main, master]
permissions:
  contents: write
jobs:
  release:
    uses: brightthemes/theme-tools/.github/workflows/theme-release.yml@main
```

```yaml
# deploy.yml
name: Deploy
on:
  push:
    branches: [main, master]
    # Changes the demo site doesn't show
    paths-ignore: ['**.md', 'LICENSE*', '.github/**', 'demo/**', 'theme-tools.json']
jobs:
  deploy:
    uses: brightthemes/theme-tools/.github/workflows/theme-deploy.yml@main
    secrets: inherit
```

### Actions minutes

The workflows run only what a change needs, since every repository's minutes count:

- **CI** (build, gscan, the scripts check, zip: about a minute) runs on every pull request push; a newer push cancels the run before it.
- **Quality** (about five minutes) runs after CI passes, and not on drafts (mark the pull request ready to run it), nor when a pull request only changes docs (`*.md`, `LICENSE`) or `.github/`. It also skips Dependabot's minor and patch updates (the CI job still builds, runs GScan and zips them before the automerge); its major updates, in the `npm-major` group, keep it. On CI, Lighthouse runs once per page (`quality.lighthouseRuns` to change it), locally three times.
- **Release** checks only commits whose message starts with `v`; **Deploy** skips pushes that only change docs, `.github/`, `demo/` or `theme-tools.json`.
- **Dependabot** runs monthly (`interval: monthly` in `.github/dependabot.yml`), with minor and patch updates grouped into one pull request; security updates still come when they're published.

## Commands

| Command | What it does |
|---|---|
| `theme-tools test` | gscan, Ghost's theme validator |
| `theme-tools zip [--no-build] [--demo]` | `npm run build`, gscan, the scripts and structure checks, then `dist/<name>.zip`; `--demo` makes `dist/demo/<name>.zip` for the demo site, with the templates in `demo/` its routes use (the deploy workflow uploads that one) |
| `theme-tools scripts` | the scripts check (below) on its own |
| `theme-tools structure` | the templates, pages and routes check (below) on its own |
| `theme-tools repo` | checks for our own theme repos, never a buyer's copy, so `zip` and `test` don't run it (CI and `release` do): fails when the repo has a `CUSTOMIZATIONS.md`, the log `AGENTS.md` asks a buyer's assistant to keep. Our own sessions read `AGENTS.md` too; the theme's `DEVELOPMENT.md` tells them not to create one |
| `theme-tools demo` | sets up the demo site (the deploy workflow runs it after the upload): writes the Style guide page at `/style/` (`lib/style-page.mjs`: every card Ghost's editor offers, in its styles and layouts, with Unsplash images and public sample media; the same on every demo, rewritten on every deploy, and the older style pages `/elements/` and `/style-guide/` go back to drafts), runs `demo/pages.mjs`, which creates the pages the page templates run on, or gives an existing one its template, and uploads `demo/routes-demo.yaml`; each only when the theme has the file. `GHOST_URL` and `ADMIN_API_KEY` (the deploy's secrets) name the site. Ghost takes routes only from a signed-in staff user, never an integration key, so the routes go up only with `GHOST_EMAIL` and `GHOST_PASSWORD` too (in the workflow, the `GHOST_STAFF_EMAIL` and `GHOST_STAFF_PASSWORD` secrets), and with Ghost's staff device verification off on that site (`"security": { "staffDeviceVerification": false }` in its config), or the sign-in waits for an emailed code. Without them, it says so, and the routes are uploaded by hand in **Settings › Advanced › Labs** when they change |
| `theme-tools migrate-demo <old URL> <new URL> [--replace] [--tiers] [--dir <folder>]` | copies a demo site as it is to a new Ghost (below); runs anywhere, not only in a theme's folder |
| `theme-tools deploy-secrets <owner/repo> <demo site URL> [--dry-run]` | points a theme repo's Deploy workflow at a demo site: signs in there as a staff user (`GHOST_STAFF_EMAIL`, `GHOST_STAFF_PASSWORD`), creates a "GitHub deploy" custom integration (or reuses it) for the Admin API key, then sets `GHOST_ADMIN_API_URL`, `GHOST_ADMIN_API_KEY`, `GHOST_STAFF_EMAIL` and `GHOST_STAFF_PASSWORD` on the repo with `gh secret set` (values on stdin). Run it where `gh` is signed in with access to the repo's secrets; `--dry-run` only gets the key ready |
| `theme-tools sync [--interval <seconds>] [--no-build]` | keeps a local checkout up to date with its branch while someone else pushes to it (a teammate, a cloud session): fetches the current branch every 30 seconds (`--interval`, at least 10) and, when there are new commits, fast-forwards and runs `npm run build` (`--no-build` when `npm run dev` is running, since Vite rebuilds by itself). It never merges, rebases or touches local changes: with local commits the remote doesn't have, or local edits to the files a commit changes, it says so once and waits. Themes run it as `npm run dev:sync` |
| `theme-tools stamp` | writes `<meta name="ghost-theme" content="Name 1.2.0">` into `default.hbs` |
| `theme-tools setup [--with-deps]` | installs the quality checks' dependencies and Chromium (`--with-deps`: its system libraries too, for CI) |
| `theme-tools quality [--no-zip]` | the quality checks (below) |
| `theme-tools a11y` | the accessibility and smoke checks only, in under a minute, against `npm run dev` (or `BASE_URL`); no build, HTML validation, Lighthouse or budget |
| `theme-tools release [minor\|patch\|major] [--no-quality] [--no-push]` | the release (below) |

### scripts

A template that loads a built script with a plain `<script src="{{asset "built/swiper.js"}}">`, without `type="module"`, gets a classic script: an `import` or `export` statement in it is a syntax error in the browser, and nothing in the file runs. A bundler adds one when entries share a chunk (Vite's `output.keepNames` with a second entry imports `rolldown-runtime.js`). The quality checks only see it on pages that render that script, so this check reads the templates instead:

- every `.hbs` file in the theme (templates, partials, `demo/`), for `<script>` tags that load a theme file (`{{asset "…js"}}` or `/assets/…js`) without `type="module"`
- each of those files must exist, and compile as a classic script (Node's `vm.Script`): no `import` or `export` statement, while a dynamic `import()` is fine

It fails with the template, the file and the reason. `zip` runs it after the build, so CI, releases and deploys do too; CI also runs it from theme-tools' `main`, so every theme gets it before its lockfile moves.

### structure

Every theme follows one standard for templates, pages and routes (Skeleton's `DEVELOPMENT.md`, "Templates, pages and routes"). This check reads the theme's files and fails on:

- **routes.yaml:** a missing file; the short form (`/signup/: members/signup`); a route for a single page (anything under `routes:` that isn't a paginated channel, `controller: channel`, a feed, `content_type`, or a static home on `/` with no collection there), which should be a page with a `custom-template-*` template; a `/` route next to a collection on `/`; a template in a folder; a template that doesn't exist
- **templates at the root:** anything other than Ghost's own (`default`, `index`, `home`, `post`, `page`, `tag`, `author`, `error`, `error-404`…), `custom-post-<name>` (posts), `custom-template-<name>` (pages) and the templates routes.yaml uses; slug templates (`page-<slug>`, `post-<slug>`, `tag-<slug>`); demo templates; `private.hbs` (the zip leaves it out)
- **templates in folders** other than `partials/` and `demo/` (`members/`)
- **demo files** outside `demo/`, and demo routes not named `demo/routes-demo.yaml` (its templates must exist)
- **pages read by slug** (`{{#get "pages" filter="slug:…"}}`, literal slugs) not named `home-<name>` (home page sections) or `section-<name>` (everything else)
- **Portal links written by hand**, in a theme with the **Members links** setting (`members_links`: `Portal` or `Theme pages`): any `data-portal` or `#/portal/…` link outside `partials/member-link.hbs`, which gives sign in, sign up, the account and the plans their `href` from the setting (`<a {{> member-link to="signin"}}>`). The actions only Portal can do pass: a tier's checkout (`signup/{{id}}/monthly` or `yearly`) and changing plan (`account/plans`) in `partials/member-tiers.hbs` and `member-subscriptions.hbs`. A theme lists another Portal-only link under `structure.allow` as `portal:<file>:<link>`, with a reason (`portal:partials/support.hbs:support`)

A sold theme keeps its older names, since posts store their template's name and buyers' `routes.yaml` and pages use the old ones. Each is listed in `theme-tools.json` under `structure.allow`, with a reason; `*` matches any characters:

```json
{ "structure": { "allow": [
  { "path": "custom-with-*.hbs", "reason": "Post templates sold under these names: posts store the template name" },
  { "path": "/signup/", "reason": "Buyers' routes.yaml points here: moves to custom-template-signup at the next major release" },
  { "path": "slug:cta", "reason": "Buyers' pages have this slug" }
] } }
```

The path is the template file, the route (`/signup/`), the folder (`members/`), `routes.yaml /signup/` for the short form, `demo …` for a demo route, or `slug:<slug>`. An entry that no longer matches anything is reported, so the list shrinks as a theme moves to the standard. `zip` runs the check, and CI runs it from `main`, like the scripts check.

### migrate-demo

Copies a demo site to a new Ghost as it is, for moving the demos to another host:

1. Signs in to both sites as a staff user: `FROM_GHOST_EMAIL` and `FROM_GHOST_PASSWORD` for the old one, `TO_GHOST_EMAIL` and `TO_GHOST_PASSWORD` for the new one. An email can be a comma-separated list; each is tried with the password. When a site has staff device verification on, it asks for the emailed code (in a terminal; elsewhere it stops and says so).
2. Saves the old site in `demo-migration/<host>/` (or `--dir`): the content export, the settings, `routes.yaml`, the redirects, the active theme's zip and its custom settings, and every image, media file and file the content and settings use (an image's originals only: Ghost makes the sizes). That folder is also the old site's backup; it holds the site's settings, so keep it out of git (`.gitignore` has it here).
3. On the new site: uploads and activates the theme, deletes its posts, pages and tags, imports the files (a zip per kind, so each keeps its path) and then the content, and sets the site settings it copies (title, description, logo, icon, cover, accent color, navigation, code injection, meta and social fields, fonts, Portal and the sign-up access; never email, Stripe or the support address), the theme's custom settings, `routes.yaml` and the redirects.. Then it sets the tiers as on the old site (Ghost's importer can leave paid tiers out, drop their descriptions and benefits, and make archived ones active again): name, description, benefits, prices, visibility, trial days, welcome page and archived or not, matched by slug or name, the missing ones created. `--tiers` does only this step, for a site copied before. Members and offers aren't copied; a paid tier takes payments once the site has Stripe connected (test mode does for a demo).
4. Checks: post, page and tag counts on both sites, and every copied file answering on the new one (`broken-on-new-site.txt`; files the old site no longer has are in `missing-files.txt`).

It stops before changing anything when the new site has posts or pages of its own (anything but Ghost's starter content or an earlier copy of the same site): `--replace` deletes them. It also stops before the content import when the imported files don't answer at the site's own `/content/…` paths (a host that keeps uploads in object storage), since the content's references would point nowhere. Run it again for the same pair to redo a copy.

### quality

Installs the latest Ghost 6 once (in `~/.cache/ghost-theme-tests`, never under `/tmp`: gscan deletes files from themes it finds there), starts it on port 2369 with a fresh database, uploads the zip, imports `demo/content.json`, uploads `routes.yaml` and sets a navigation with a dropdown. The demo's images on other hosts (picsum.photos, Ghost's default cover) are uploaded to that Ghost first and cached, so Ghost resizes them as it would a publisher's images and Lighthouse measures what a real site serves; Unsplash images stay, since Ghost resizes those by URL. Then:

- **Playwright**, desktop and mobile, on each page: status code, console errors, horizontal scrolling, HTML validation, and axe in each color scheme. Also the color scheme toggle, the mobile menu and a dropdown, with axe on the open menus.
- **Accessibility checks axe can't make** (`quality/a11y.spec.mjs`), each failing the run when `enforce` is on:
  - **Keyboard:** the first Tab stop is a skip link that moves to its target; every Tab stop is visible (not hidden, off-screen or covered) and has a visible focus style (the element looks different focused than not); Enter opens the dropdown and the mobile menu, Tab moves into the mobile menu, and Escape closes them with focus back on their button. WCAG 2.1.2, 2.4.1, 2.4.3, 2.4.7.
  - **Reflow:** no horizontal scrolling at 320px wide (400% zoom), also with WCAG's increased text spacing; text clipped by that spacing is listed, not failed. WCAG 1.4.10, 1.4.12.
  - **Reduced motion:** with it on, no animation runs forever or longer than 5 seconds; smooth scrolling that stays on is listed. WCAG 2.2.2.
  - **Forced colors** (Windows High Contrast): screenshots of the home page and the post in `quality-results/forced-colors/`, to look at.
- **Signed in** (`quality/members.spec.mjs`): the test Ghost also gets a second newsletter, four custom fields on Ghost 6.78+ (short text, list and address members can edit, and a read-only one), and a member, Reader O'Brien, signed in once through a Ghost sign-in link. As that member:
  - each page in `quality.members.pages` (the account and membership pages and the home page by default): status, console errors, horizontal scrolling and axe in each color scheme; pages the site doesn't have are skipped
  - on an account page built from Skeleton's member partials (`data-member-*` hooks): the name is shown and saved, a newsletter goes on and off, and, where the page shows the custom fields (`data-member-custom-fields`; a theme can leave them out), the read-only one is shown and one is saved, each checked against what Ghost then holds
- Before axe reads a page, empty text fields get sample text: an empty field has no text to check contrast on, so light text on a white field in dark mode would otherwise pass.
- **Lighthouse** on the home page and the longest post (3 runs each).
- **Size budget** of the built files, gzipped.

The pages come from the demo content: home, page 2, the longest post, a members-only and a paid post, a post and a page for each custom template, a page, the most-used tag and author, and the 404 page. Their URLs come from Ghost, so collections in `routes.yaml` are respected.

Signed-in checks run only on the test Ghost `quality` starts, not with `BASE_URL` or in `a11y`.

On GitHub Actions, the summary of each run is also written to the run's page (the job summary).

Results land in `quality-results/`: `report/index.html` (Playwright), `findings/` (one JSON per page and check), `forced-colors/`, `lighthouse/` and `pages.json`.

Automated checks find part of what WCAG asks. Before a release, also listen to the home page and a post with a screen reader (VoiceOver on a Mac, NVDA on Windows): headings, landmarks, link and button names, image descriptions, and the menus.

### a11y

The quick version while you work: with `npm run dev` running (or `BASE_URL` pointing at any Ghost with the theme active), it runs the Playwright checks above in under a minute. The pages come from `demo/content.json` at Ghost's default URLs; ones the site doesn't have are skipped.

Environment variables: `BASE_URL` tests a running Ghost instead (it must have the demo content); `GHOST_VERSION`, `GHOST_PORT`, `GHOST_DIR`; `CHROMIUM_PATH` and `CHROME_PATH` use a local Chromium.

### release

Needs a clean working tree. Bumps the version (minor by default), stamps `default.hbs`, zips, runs `quality` (unless `--no-quality` or `"release": { "quality": false }`), then commits `package.json`, `package-lock.json` and `default.hbs` as `vX.Y.Z` and pushes. If anything fails, the version bump is undone. The theme's release workflow publishes the GitHub release from that commit. Then update the site: the release ends by printing the step (and the release workflow puts it on its run's summary): run **Theme release** in the site repo, brightthemes (Actions › Theme release › Run workflow, with the slug and version), or `npm run theme:release -- <slug> <version> --repo <checkout>` there, and merge the pull request it opens. The theme repos don't send it by themselves: the organization is on GitHub Free, so they can't share an organization secret (`SITE_DISPATCH_TOKEN`).

## theme-tools.json

Optional, in the theme's root. Every key is optional; these are the defaults:

```json
{
  "zip": { "exclude": [] },
  "structure": { "allow": [] },
  "release": { "quality": true, "stamp": true },
  "quality": {
    "enforce": true,
    "report": false,
    "pages": null,
    "extraPages": [],
    "lighthousePages": ["home", "post"],
    "colorScheme": { "attribute": "data-color-scheme", "values": ["light", "dark"] },
    "interactions": {
      "colorSchemeToggle": "[data-color-scheme-toggle]",
      "menuToggle": "[data-menu-toggle]",
      "menu": "#menu",
      "dropdownToggle": {
        "desktop": "[data-nav=\"header\"] li.is-mainitem > button",
        "mobile": "[data-nav=\"mobile\"] li.is-mainitem > button"
      }
    },
    "a11y": {
      "skipLink": true,
      "tabStops": 40,
      "keyboardPages": ["home", "post"],
      "reflowPages": ["home", "post", "page", "tag", "author", "error-404"],
      "motionPages": ["home", "post"],
      "forcedColorsPages": ["home", "post"]
    },
    "axe": { "failOn": ["critical", "serious"], "ignore": [] },
    "html": { "maxErrors": 0, "ignore": [] },
    "lighthouse": { "performance": 0.85, "accessibility": 0.95, "best-practices": 0.95, "seo": 0.95 },
    "budget": {},
    "members": { "enabled": true, "pages": ["/account/", "/membership/", "/"] },
    "ghost": { "navigation": null, "accentColor": "#5544ff", "routes": true }
  }
}
```

- **`zip.exclude`**: more `zip -x` patterns, added to the built-in ones (`dist*`, `demo*`, `node_modules*`, dotfiles, `TODO.md`, `private.hbs`, `theme.js`, `scripts*`, `prototypes*`, `tests*`, `quality-results*`, `DEVELOPMENT.md`, `CLAUDE.md`, `theme-tools.json`). `AGENTS.md` ships on purpose: it tells buyers' AI assistants how the theme works, so internal notes (setup steps, the brief, release notes) belong in `DEVELOPMENT.md`.
- **`structure.allow`**: older template, route and slug names a sold theme keeps, each `{ "path", "reason" }` (see [structure](#structure)).
- **`quality.enforce`**: `false` reports findings without failing on them (only the smoke checks fail), for a first run on an older theme.
- **`quality.report`**: `true` reports everything, smoke checks and Lighthouse included, and the run always passes. For a theme moving to theme-tools: its CI shows the findings without blocking pull requests, until the fixes land and it's turned off. On GitHub Actions the summary also goes on the run's page.
- **`quality.pages`**: replaces the picked pages; `extraPages` adds to them. Each is `{ "name": "…", "path": "/…/" }`, with `"status": 404` for an expected error.
- **`quality.lighthouseRuns`**: Lighthouse runs per page (default 1 on CI, 3 locally; the median counts).
- **`quality.colorScheme`**: `{ "attribute", "values" }` sets an attribute on `<html>`; `{ "class": "dark" }` toggles a class; `null` tests one scheme, as the page loads.
- **`quality.interactions`**: the selectors for the menu test; `null` skips that part (the summary lists what was skipped).
- **`quality.a11y`**: the keyboard, reflow, motion and forced colors checks, by page name (the names in `quality-results/pages.json`). `skipLink: false` for a theme without one; `tabStops` is how many Tab stops the keyboard check follows.
- **`quality.axe.ignore`** and **`quality.html.ignore`**: findings to ignore, each with a `reason`. `{ "id": "rule", "target": "part of the selector" }` for axe, `{ "match": "start of the message" }` for HTML. Findings in Ghost's own card markup are ignored already.
- **`quality.budget`**: `{ "assets/built/app.js": 40 }`, in gzipped KB.
- **`quality.members`**: `enabled: false` sets up no member and skips the signed-in checks; `pages` are the pages checked signed in.
- **`quality.ghost.navigation`**: Ghost navigation items (`[{ "label", "url" }]`) instead of the default, which has a dropdown in Skeleton's style (`-` items).

## Versions

Themes use `main`: the package as `github:brightthemes/theme-tools#main`, pinned to a commit by each theme's lockfile (`npm update @brightthemes/theme-tools` moves it), and the workflows as `@main`, which every theme picks up at once. Skeleton is the testing ground for changes to theme-tools:

1. Change theme-tools on a branch.
2. In a Skeleton branch, install that branch (`npm install github:brightthemes/theme-tools#<branch>`) and, for workflow changes, point Skeleton's workflows to `@<branch>`. Open a pull request: Skeleton's CI runs the checks with the change.
3. Once it passes, merge the theme-tools branch, and set Skeleton back to `#main` and `@main` (`npm install github:brightthemes/theme-tools#main` updates its lockfile to the merged commit).

Workflow changes reach every theme as soon as they're on `main`, so test those on Skeleton first.
