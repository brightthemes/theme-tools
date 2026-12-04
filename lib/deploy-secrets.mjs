import { spawnSync } from 'child_process';
import { CommandError } from './run.mjs';
import { Site } from './migrate.mjs';

// Points a theme repo's Deploy workflow at a demo site: on the site, a "GitHub deploy" custom integration
// (reused when it's there) gives the Admin API key; then `gh secret set` writes the four secrets the deploy
// reads: GHOST_ADMIN_API_URL, GHOST_ADMIN_API_KEY, GHOST_STAFF_EMAIL and GHOST_STAFF_PASSWORD (the staff
// sign-in uploads routes.yaml). Runs where `gh` is signed in with access to the repo's secrets.
// --dry-run gets the key ready on the site and writes nothing to GitHub.
const INTEGRATION = 'GitHub deploy';

export async function deploySecrets({ repo, url, dryRun = false }) {
  if (!repo || !url || !/^[\w.-]+\/[\w.-]+$/.test(repo)) {
    throw new CommandError('Usage: theme-tools deploy-secrets <owner/repo> <demo site URL> [--dry-run]');
  }
  const email = process.env.GHOST_STAFF_EMAIL || '';
  const password = process.env.GHOST_STAFF_PASSWORD || '';
  if (!email || !password) throw new CommandError('Set GHOST_STAFF_EMAIL and GHOST_STAFF_PASSWORD (a staff user of the demo site).');

  const site = new Site(url);
  await site.signIn(email.split(',').map((e) => e.trim()).filter(Boolean), password);

  const { integrations } = await site.fetch('/integrations/?limit=all&include=api_keys');
  let integration = integrations.find((i) => i.name === INTEGRATION && i.type === 'custom');
  if (!integration) {
    ({ integrations: [integration] } = await site.fetch('/integrations/?include=api_keys', {
      method: 'POST', json: { integrations: [{ name: INTEGRATION, description: 'The theme repo\'s Deploy workflow uploads the theme with this key' }] }
    }));
    console.log(`Created the "${INTEGRATION}" integration on ${site.host}`);
  } else {
    console.log(`Using the "${INTEGRATION}" integration on ${site.host}`);
  }
  const adminKey = integration.api_keys?.find((k) => k.type === 'admin');
  if (!adminKey?.secret) throw new CommandError(`${site.host}: the "${INTEGRATION}" integration has no Admin API key`);

  const secrets = {
    GHOST_ADMIN_API_URL: site.url,
    // Newer Ghost (6.8x) gives the whole id:secret key as the secret; earlier ones only the secret
    GHOST_ADMIN_API_KEY: adminKey.secret.includes(':') ? adminKey.secret : `${adminKey.id}:${adminKey.secret}`,
    GHOST_STAFF_EMAIL: site.username,
    GHOST_STAFF_PASSWORD: password
  };
  if (dryRun) {
    console.log(`Dry run: would set ${Object.keys(secrets).join(', ')} on ${repo} (GHOST_ADMIN_API_URL ${site.url}, GHOST_STAFF_EMAIL ${site.username})`);
    return;
  }
  for (const [name, value] of Object.entries(secrets)) {
    // The value goes in on stdin, never on the command line
    const { status, stderr, error } = spawnSync('gh', ['secret', 'set', name, '--repo', repo], { input: value, encoding: 'utf8' });
    if (error) throw new CommandError(`gh: ${error.message} (install the GitHub CLI and run gh auth login)`);
    if (status !== 0) throw new CommandError(`gh secret set ${name} --repo ${repo}: ${stderr.trim()}`);
  }
  console.log(`✓ ${repo}: deploys go to ${site.url}`);
}
