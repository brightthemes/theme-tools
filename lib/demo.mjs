import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { execFileSync } from 'child_process';
import { createHmac } from 'crypto';
import { root } from './config.mjs';
import { CommandError } from './run.mjs';
import { stylePage } from './style-page.mjs';

// Slugs of the style pages the demos had before the shared one: put back to drafts, so a demo has one
const OLD_STYLE_PAGES = ['elements', 'style-guide'];

// The Admin API with the integration key (a short-lived token per request)
function adminApi(url, key) {
  const [id, secret] = key.split(':');
  const b64 = (data) => Buffer.from(data).toString('base64url');
  const token = () => {
    const now = Math.floor(Date.now() / 1000);
    const head = b64(JSON.stringify({ alg: 'HS256', typ: 'JWT', kid: id }));
    const body = b64(JSON.stringify({ iat: now, exp: now + 300, aud: '/admin/' }));
    return `${head}.${body}.${createHmac('sha256', Buffer.from(secret, 'hex')).update(`${head}.${body}`).digest('base64url')}`;
  };
  return async (path, method = 'GET', body) => {
    const res = await fetch(`${url}/ghost/api/admin${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', 'Accept-Version': 'v6.0', Authorization: `Ghost ${token()}` },
      body: body ? JSON.stringify(body) : undefined
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok && res.status !== 404) throw new CommandError(`${method} ${path}: ${res.status} ${JSON.stringify(json).slice(0, 300)}`);
    return res.ok ? json : null;
  };
}

// The Style guide (/style/), the same on every demo: created, or rewritten to the current version; the older style
// pages go back to drafts
async function writeStylePage(api) {
  const page = stylePage();
  const existing = (await api(`/pages/slug/${page.slug}/`))?.pages?.[0];
  if (existing) {
    await api(`/pages/${existing.id}/`, 'PUT', { pages: [{ ...page, status: 'published', updated_at: existing.updated_at }] });
    console.log(`Updated the Style guide (/${page.slug}/)`);
  } else {
    await api('/pages/', 'POST', { pages: [{ ...page, status: 'published' }] });
    console.log(`Created the Style guide (/${page.slug}/)`);
  }
  for (const slug of OLD_STYLE_PAGES) {
    const old = (await api(`/pages/slug/${slug}/`))?.pages?.[0];
    if (old?.status === 'published') {
      await api(`/pages/${old.id}/`, 'PUT', { pages: [{ status: 'draft', updated_at: old.updated_at }] });
      console.log(`Unpublished the older style page /${slug}/`);
    }
  }
}

// Sets up the demo site after a deploy: writes the Style guide page (lib/style-page.mjs, the same on every
// demo), runs demo/pages.mjs (the pages the page templates run on, each with its template) and uploads
// demo/routes-demo.yaml (the demo home pages and the theme's collections). The last two run only when the
// theme has the file. GHOST_URL and ADMIN_API_KEY (id:secret, from a custom
// integration) name the site, the same values the deploy uses. Ghost takes a routes upload only from a
// signed-in staff user, not from an integration, so the routes go up only with GHOST_EMAIL and
// GHOST_PASSWORD too (a staff user; Ghost's staff device verification has to be off for a sign-in from CI).
export async function demo() {
  const url = (process.env.GHOST_URL || '').replace(/\/$/, '').replace(/\/ghost(\/api.*)?$/, '');
  const key = process.env.ADMIN_API_KEY || '';
  const [id, secret] = key.split(':');
  if (!url || !(id && secret)) throw new CommandError('Set GHOST_URL and ADMIN_API_KEY (id:secret).');

  await writeStylePage(adminApi(url, key));

  const routes = join(root, 'demo', 'routes-demo.yaml');
  const pages = join(root, 'demo', 'pages.mjs');
  if (!existsSync(routes) && !existsSync(pages)) {
    console.log('No demo/routes-demo.yaml or demo/pages.mjs: nothing more to set up');
    return;
  }

  if (existsSync(pages)) {
    console.log('Running demo/pages.mjs');
    // The integration key only: pages.mjs signs in with GHOST_EMAIL and GHOST_PASSWORD when there's no key
    const { GHOST_EMAIL, GHOST_PASSWORD, ...env } = process.env;
    execFileSync(process.execPath, [pages], { cwd: root, stdio: 'inherit', env: { ...env, GHOST_URL: url, ADMIN_API_KEY: key } });
  }

  if (existsSync(routes)) {
    const { GHOST_EMAIL: email, GHOST_PASSWORD: password } = process.env;
    if (!(email && password)) {
      console.log('demo/routes-demo.yaml not uploaded: Ghost takes routes only from a staff user (set GHOST_EMAIL and GHOST_PASSWORD).\n' +
        'Upload it in Settings › Advanced › Labs › Routes when it changes.');
      return;
    }
    const headers = { Origin: url, 'Accept-Version': 'v6.0' };
    const session = await fetch(`${url}/ghost/api/admin/session/`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: email, password })
    });
    if (!session.ok) throw new CommandError(`Signing in as GHOST_EMAIL: ${session.status} ${(await session.text()).slice(0, 300)}`);
    headers.Cookie = session.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    const form = new FormData();
    form.append('routes', new Blob([readFileSync(routes)], { type: 'application/yaml' }), 'routes.yaml');
    const res = await fetch(`${url}/ghost/api/admin/settings/routes/yaml/`, { method: 'POST', headers, body: form });
    if (!res.ok) throw new CommandError(`Uploading demo/routes-demo.yaml: ${res.status} ${(await res.text()).slice(0, 300)}`);
    console.log('Uploaded demo/routes-demo.yaml');
  }
}
