#!/usr/bin/env node
import { CommandError } from '../lib/run.mjs';

const help = `theme-tools: dev tooling for Bright Themes' Ghost themes (run in a theme's folder)

  theme-tools test                      gscan, Ghost's theme validator
  theme-tools zip [--no-build]          build, gscan, and zip the theme into dist/
  theme-tools scripts                   check that the built scripts the templates load without
                                        type="module" exist and have no import or export (zip runs it)
  theme-tools structure                 check templates, pages and routes against the standard (zip runs it)
  theme-tools repo                      checks for Bright Themes' own repo, not a buyer's copy: no
                                        CUSTOMIZATIONS.md (CI and release run it)
  theme-tools demo                      set up the demo site after a deploy: upload demo/routes-demo.yaml and
                                        run demo/pages.mjs (GHOST_URL, ADMIN_API_KEY: the site's integration)
  theme-tools migrate-demo <old URL> <new URL> [--replace] [--tiers] [--dir <folder>]
                                        copy a demo site as it is to a new Ghost: content, files, theme,
                                        settings, tiers, routes, redirects (FROM_GHOST_EMAIL, FROM_GHOST_PASSWORD,
                                        TO_GHOST_EMAIL, TO_GHOST_PASSWORD: staff sign-ins); not members
                                        (--tiers: only set the tiers as on the old site)
  theme-tools deploy-secrets <owner/repo> <demo site URL> [--dry-run]
                                        point a theme repo's Deploy workflow at a demo site: a "GitHub deploy"
                                        integration's Admin API key there, then the deploy's four secrets with
                                        gh (GHOST_STAFF_EMAIL, GHOST_STAFF_PASSWORD: a staff sign-in)
  theme-tools sync [--interval <s>] [--no-build]
                                        keep a local checkout up to date with its branch: fetch every 30s,
                                        fast-forward and build when there are new commits (never merges)
  theme-tools stamp                     write the version into default.hbs (<meta name="ghost-theme">)
  theme-tools setup [--with-deps]       install the quality checks' dependencies and Chromium
                                        (--with-deps: Chromium's system libraries too, for CI)
  theme-tools quality [--no-zip]        smoke, accessibility, HTML, Lighthouse and size checks on a
                                        throwaway Ghost with demo/content.json (BASE_URL: a running Ghost)
  theme-tools a11y                      the accessibility and smoke checks only, in about a minute, against
                                        \`npm run dev\` (BASE_URL: any running Ghost with the theme)
  theme-tools release [minor|patch|major] [--no-quality] [--no-push]
                                        bump, stamp, zip, quality checks, commit "vX.Y.Z" and push

Settings: theme-tools.json in the theme (see the README).`;

const [command, ...args] = process.argv.slice(2);
const flag = (name) => args.includes(name);

try {
  switch (command) {
    case 'test':
      (await import('../lib/zip.mjs')).gscan();
      break;
    case 'zip':
      (await import('../lib/zip.mjs')).zip({ build: !flag('--no-build'), demo: flag('--demo') });
      break;
    case 'scripts':
      (await import('../lib/scripts.mjs')).scripts();
      break;
    case 'repo':
      (await import('../lib/repo.mjs')).repo();
      break;
    case 'structure':
      (await import('../lib/structure.mjs')).structure();
      break;
    case 'demo':
      await (await import('../lib/demo.mjs')).demo();
      break;
    case 'migrate-demo': {
      const positional = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--dir');
      const dirAt = args.indexOf('--dir');
      await (await import('../lib/migrate.mjs')).migrateDemo({
        from: positional[0], to: positional[1], replace: flag('--replace'), dir: dirAt >= 0 ? args[dirAt + 1] : undefined,
        tiersOnly: flag('--tiers')
      });
      break;
    }
    case 'deploy-secrets': {
      const positional = args.filter((a) => !a.startsWith('--'));
      await (await import('../lib/deploy-secrets.mjs')).deploySecrets({ repo: positional[0], url: positional[1], dryRun: flag('--dry-run') });
      break;
    }
    case 'sync': {
      const at = args.indexOf('--interval');
      (await import('../lib/sync.mjs')).sync({ interval: at >= 0 ? args[at + 1] : undefined, build: !flag('--no-build') });
      break;
    }
    case 'stamp': {
      const stamped = (await import('../lib/stamp.mjs')).stamp();
      console.log(stamped ? 'Stamped default.hbs' : 'default.hbs has no theme-color or ghost-theme meta tag: nothing stamped');
      break;
    }
    case 'setup':
      (await import('../lib/deps.mjs')).setup({ withDeps: flag('--with-deps') });
      break;
    case 'quality': {
      const failures = await (await import('../lib/quality.mjs')).quality({ makeZip: !flag('--no-zip') });
      if (failures.length) {
        console.error(`\nFailed: ${failures.join(', ')}`);
        process.exitCode = 1;
      }
      break;
    }
    case 'a11y': {
      const failures = await (await import('../lib/quality.mjs')).quality({ quick: true });
      if (failures.length) {
        console.error(`\nFailed: ${failures.join(', ')}`);
        process.exitCode = 1;
      }
      break;
    }
    case 'release':
      await (await import('../lib/release.mjs')).release({
        bump: args.find((a) => !a.startsWith('-')) || 'minor',
        checks: flag('--no-quality') ? false : undefined,
        push: !flag('--no-push')
      });
      break;
    default:
      console.log(help);
      if (command && !['help', '--help', '-h'].includes(command)) process.exitCode = 1;
  }
} catch (error) {
  console.error(`\n\x1b[31m✗ ${error.message}\x1b[0m`);
  if (!(error instanceof CommandError) && process.env.DEBUG) console.error(error);
  process.exitCode = 1;
}
