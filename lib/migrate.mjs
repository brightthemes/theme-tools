import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { execFileSync } from 'child_process';
import { createInterface } from 'readline/promises';
import { CommandError } from './run.mjs';

// Copies a demo site to a new Ghost as it is: content (posts, pages, tags, staff, settings, tiers, newsletters),
// the images, media and files they use, the active theme with its custom settings, routes.yaml and the
// redirects. Members stay behind. Everything it reads from the old site is kept in the backup folder, so it
// doubles as the old site's backup. Both sites are reached as a signed-in staff user (an integration key
// can't export or import content, or upload routes).

const log = (message) => console.log(message);
const origin = (url) => new URL(url.includes('://') ? url : `https://${url}`).origin;

// Site settings copied from the old site after the import, with their image URLs moved to the new site.
// Ghost's importer leaves out most settings; the ones about email, Stripe and the site's own identity
// (members_support_address, the sending domain…) belong to the new host and aren't touched.
const SETTINGS = [
  'title', 'description', 'logo', 'icon', 'cover_image', 'accent_color', 'locale', 'timezone',
  'navigation', 'secondary_navigation', 'codeinjection_head', 'codeinjection_foot',
  'meta_title', 'meta_description', 'og_image', 'og_title', 'og_description',
  'twitter_image', 'twitter_title', 'twitter_description',
  'facebook', 'twitter', 'linkedin', 'bluesky', 'threads', 'mastodon', 'tiktok', 'youtube', 'instagram',
  'heading_font', 'body_font',
  'members_signup_access', 'comments_enabled', 'recommendations_enabled',
  'portal_name', 'portal_button', 'portal_button_style', 'portal_button_icon', 'portal_button_signup_text',
  'portal_plans', 'portal_default_plan', 'portal_signup_terms_html', 'portal_signup_checkbox_required'
];

// A staff session on a Ghost site: cookies kept between calls, the sign-in code asked for when Ghost wants one
export class Site {
  constructor(url) {
    this.url = origin(url);
    this.host = new URL(this.url).host;
    this.cookies = new Map();
  }

  keep(res) {
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';');
      const i = pair.indexOf('=');
      this.cookies.set(pair.slice(0, i), pair.slice(i + 1));
    }
  }

  async fetch(path, { method = 'GET', json, form, raw } = {}) {
    const headers = { Origin: this.url, 'Accept-Version': 'v6.0' };
    if (this.cookies.size) headers.Cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    if (json) headers['Content-Type'] = 'application/json';
    const res = await fetch(`${this.url}/ghost/api/admin${path}`, {
      method, headers, body: json ? JSON.stringify(json) : form, redirect: 'follow'
    });
    this.keep(res);
    if (raw) return res;
    if (!res.ok) throw new CommandError(`${this.host}: ${method} ${path}: ${res.status} ${(await res.text()).slice(0, 400)}`);
    const type = res.headers.get('content-type') || '';
    return type.includes('json') ? res.json() : res.text();
  }

  // Tries each email with the password; asks for Ghost's emailed sign-in code when the site wants one
  async signIn(emails, password) {
    let last;
    for (const username of emails) {
      const res = await this.fetch('/session/', { method: 'POST', json: { username, password }, raw: true });
      if (res.ok) return this.signedIn(username);
      const body = await res.json().catch(() => ({}));
      const error = body.errors?.[0] || {};
      if (res.status === 403 && /2FA/.test(error.code || '')) {
        await this.verify(username);
        return this.signedIn(username);
      }
      last = `${res.status} ${error.message || ''}`;
    }
    throw new CommandError(`${this.host}: couldn't sign in as ${emails.join(' or ')} (${last})`);
  }

  async verify(username) {
    if (!process.stdin.isTTY) {
      throw new CommandError(`${this.host} emailed a sign-in code to ${username} (staff device verification is on). ` +
        'Run this in a terminal to type the code, or turn the verification off for the site.');
    }
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    for (let i = 0; i < 3; i++) {
      const token = (await rl.question(`${this.host} emailed a sign-in code to ${username}. Code: `)).trim();
      const res = await this.fetch('/session/verify/', { method: 'PUT', json: { token }, raw: true });
      if (res.ok) { rl.close(); return; }
      log('That code didn\'t work.');
    }
    rl.close();
    throw new CommandError(`${this.host}: sign-in code not accepted`);
  }

  async signedIn(username) {
    this.username = username;
    this.version = (await this.fetch('/site/')).site.version;
    log(`Signed in to ${this.host} as ${username} (Ghost ${this.version})`);
  }

  async total(resource, filter = '') {
    return (await this.fetch(`/${resource}/?limit=1&fields=id${filter}`)).meta.pagination.total;
  }

  async upload(path, field, file, name, type) {
    const form = new FormData();
    form.append(field, new Blob([file], { type }), name);
    return this.fetch(path, { method: 'POST', form });
  }
}

// /content/images|media|files/ paths the export, the settings and the theme settings use, as they're stored
// (Ghost writes __GHOST_URL__, older content or settings may hold the site's own URL). An image's sizes
// (/size/w600/, /format/webp/) come from the original, so only the original is copied.
function mediaPaths(text, site) {
  const host = site.host.replace(/^www\./, '').replace(/\./g, '\\.');
  const re = new RegExp(`(?:__GHOST_URL__|https?:\\\\?/\\\\?/(?:www\\.)?${host})(\\\\?/content\\\\?/(?:images|media|files)\\\\?/[^"'\\s\\\\)<>?#,]+)`, 'g');
  const paths = new Set();
  for (const [, p] of text.matchAll(re)) {
    paths.add(p.replace(/\\\//g, '/').replace(/\/size\/w\d+(h\d+)?\//, '/').replace(/\/format\/\w+\//, '/'));
  }
  return [...paths].sort();
}

// Absolute URLs to the old site's files become __GHOST_URL__, so they follow the new site's URL
function relativeMedia(text, site) {
  const host = site.host.replace(/^www\./, '').replace(/\./g, '\\.');
  return text.replace(new RegExp(`https?:(\\\\?/)\\1(?:www\\.)?${host}(?=\\\\?/content\\\\?/(?:images|media|files)\\\\?/)`, 'g'), '__GHOST_URL__');
}

const moveUrls = (value, from, to) => typeof value === 'string'
  ? value.replaceAll('__GHOST_URL__/content/', `${to.url}/content/`).replace(new RegExp(`https?://(www\\.)?${from.host.replace(/^www\./, '').replace(/\./g, '\\.')}(?=/content/)`, 'g'), to.url)
  : value;

async function download(site, path, file) {
  const res = await fetch(site.url + path);
  if (!res.ok) return res.status;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  return 0;
}

// Ghost 6.78+ imports in the background: wait until the counts reach the export's
async function waitForImport(site, expected, seconds = 600) {
  let found;
  for (let i = 0; i < seconds; i += 2) {
    found = { posts: await site.total('posts'), pages: await site.total('pages') };
    if (found.posts >= expected.posts && found.pages >= expected.pages) return found;
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new CommandError(`The import didn't finish in ${seconds}s: ${found.posts} of ${expected.posts} posts, ${found.pages} of ${expected.pages} pages`);
}

// Ghost's importer brings tiers back only in part: it can leave paid tiers out, drop descriptions and
// benefits, and make archived tiers active again. This sets the new site's tiers to the old one's: matched by
// slug (then by name), the others created, and the new site's own paid tiers the old one doesn't have archived.
// Prices are the tiers' own; they reach Stripe once the site has it connected (test mode is fine for a demo).
const TIER_FIELDS = ['name', 'description', 'benefits', 'visibility', 'active', 'welcome_page_url', 'trial_days', 'monthly_price', 'yearly_price', 'currency'];
const FREE_TIER_FIELDS = ['name', 'description', 'benefits', 'visibility', 'welcome_page_url'];

async function copyTiers(from, to) {
  const list = async (site) => (await site.fetch('/tiers/?limit=all&include=monthly_price,yearly_price,benefits')).tiers;
  const source = await list(from);
  const target = await list(to);
  const used = new Set();
  const counts = { updated: 0, created: 0, archived: 0, unchanged: 0 };
  const pick = (tier, fields) => Object.fromEntries(fields.filter((k) => k in tier).map((k) => [k, tier[k] ?? null]));
  const same = (a, b, fields) => fields.every((k) => JSON.stringify(a[k] ?? null) === JSON.stringify(b[k] ?? null));

  for (const tier of source) {
    const match = target.find((t) => !used.has(t.id) && t.type === tier.type && t.slug === tier.slug) ||
      target.find((t) => !used.has(t.id) && t.type === tier.type && t.name === tier.name);
    const fields = tier.type === 'free' ? FREE_TIER_FIELDS : TIER_FIELDS;
    const body = pick(tier, fields);
    if (match) {
      used.add(match.id);
      if (same(match, tier, fields)) { counts.unchanged++; continue; }
      await to.fetch(`/tiers/${match.id}/`, { method: 'PUT', json: { tiers: [body] } });
      counts.updated++;
    } else if (tier.type === 'paid') {
      const { tiers: [created] } = await to.fetch('/tiers/', { method: 'POST', json: { tiers: [{ ...body, active: true }] } });
      // A tier is created active; an archived one is archived after
      if (tier.active === false) await to.fetch(`/tiers/${created.id}/`, { method: 'PUT', json: { tiers: [{ active: false }] } });
      counts.created++;
    }
  }
  for (const t of target) {
    if (used.has(t.id) || t.type !== 'paid' || t.active === false) continue;
    await to.fetch(`/tiers/${t.id}/`, { method: 'PUT', json: { tiers: [{ active: false }] } });
    counts.archived++;
  }

  // Check: every tier as on the old site
  const after = await list(to);
  const wrong = source.filter((tier) => {
    const fields = tier.type === 'free' ? FREE_TIER_FIELDS : TIER_FIELDS;
    return !after.some((t) => t.type === tier.type && t.name === tier.name && same(t, tier, fields));
  });
  const active = (tiers) => tiers.filter((t) => t.active !== false).length;
  log(`Tiers: ${active(after)} active, ${after.length - active(after)} archived (the old site: ${active(source)} and ${source.length - active(source)}); ` +
    `${counts.updated} updated, ${counts.created} created, ${counts.archived} archived, ${counts.unchanged} already right` +
    `${wrong.length ? `; not matching the old site: ${wrong.map((t) => t.name).join(', ')}` : ''}`);
  return wrong.length;
}

export async function migrateDemo({ from: fromUrl, to: toUrl, replace = false, dir, tiersOnly = false }) {
  const password = (name) => process.env[name] || '';
  const emails = (name) => (process.env[name] || '').split(',').map((e) => e.trim()).filter(Boolean);
  const fromEmails = emails('FROM_GHOST_EMAIL');
  const toEmails = emails('TO_GHOST_EMAIL');
  if (!fromUrl || !toUrl) throw new CommandError('Usage: theme-tools migrate-demo <old site URL> <new site URL> [--replace]');
  if (!fromEmails.length || !password('FROM_GHOST_PASSWORD') || !toEmails.length || !password('TO_GHOST_PASSWORD')) {
    throw new CommandError('Set FROM_GHOST_EMAIL and FROM_GHOST_PASSWORD (the old site) and TO_GHOST_EMAIL and TO_GHOST_PASSWORD (the new one). An email can be a comma-separated list: each is tried.');
  }

  const from = new Site(fromUrl);
  const to = new Site(toUrl);
  if (from.url === to.url) throw new CommandError('The old and the new site are the same.');
  const backup = dir || join(process.cwd(), 'demo-migration', from.host);
  const media = join(backup, 'import');
  mkdirSync(backup, { recursive: true });
  log(`\n${from.url} → ${to.url} (backup in ${backup})`);

  await from.signIn(fromEmails, password('FROM_GHOST_PASSWORD'));
  await to.signIn(toEmails, password('TO_GHOST_PASSWORD'));
  if (tiersOnly) return { tiersWrong: await copyTiers(from, to) };

  // The new site has to be empty: Ghost's starter content at most, or a previous run of this copy
  const exportData = await from.fetch('/db/');
  const data = exportData.db[0].data;
  const sourceSlugs = new Set((data.posts || []).map((p) => p.slug));
  const existing = [];
  for (const resource of ['posts', 'pages']) {
    let page = 1;
    while (page) {
      const res = await to.fetch(`/${resource}/?limit=100&page=${page}&fields=slug,title&filter=status:[draft,published,scheduled,sent]`);
      existing.push(...res[resource]);
      page = res.meta.pagination.next;
    }
  }
  const STARTER = new Set(['coming-soon', 'about', 'welcome', 'about-this-site']);
  const foreign = existing.filter((p) => !sourceSlugs.has(p.slug) && !STARTER.has(p.slug));
  if (foreign.length && !replace) {
    throw new CommandError(`${to.host} already has content of its own (${foreign.slice(0, 5).map((p) => p.slug).join(', ')}${foreign.length > 5 ? '…' : ''}). ` +
      'Copying replaces all of it: run again with --replace if that\'s right.');
  }

  // Everything else from the old site, saved first
  writeFileSync(join(backup, 'content.json'), JSON.stringify(exportData));
  const settings = Object.fromEntries((await from.fetch('/settings/')).settings.map((s) => [s.key, s.value]));
  writeFileSync(join(backup, 'settings.json'), JSON.stringify(settings, null, 2));
  const routes = await from.fetch('/settings/routes/yaml/');
  writeFileSync(join(backup, 'routes.yaml'), routes);
  const redirectsRes = await from.fetch('/redirects/download/', { raw: true });
  const redirects = redirectsRes.ok ? await redirectsRes.text() : '';
  const redirectsName = /yaml/.test(redirectsRes.headers.get('content-disposition') || redirectsRes.headers.get('content-type') || '') ? 'redirects.yaml' : 'redirects.json';
  if (redirects) writeFileSync(join(backup, redirectsName), redirects);
  const theme = (await from.fetch('/themes/active/')).themes[0];
  const themeRes = await from.fetch(`/themes/${theme.name}/download/`, { raw: true });
  if (!themeRes.ok) throw new CommandError(`${from.host}: couldn't download the theme ${theme.name} (${themeRes.status})`);
  const themeZip = Buffer.from(await themeRes.arrayBuffer());
  writeFileSync(join(backup, `${theme.name}.zip`), themeZip);
  const themeSettings = (await from.fetch('/custom_theme_settings/')).custom_theme_settings;
  writeFileSync(join(backup, 'theme-settings.json'), JSON.stringify(themeSettings, null, 2));
  log(`Saved the content (${data.posts?.length || 0} posts and pages), settings, routes, redirects and the theme ${theme.name} ${theme.package?.version || ''}`);

  // The files the content and settings use
  const text = JSON.stringify(exportData) + JSON.stringify(settings) + JSON.stringify(themeSettings);
  const paths = mediaPaths(text, from);
  rmSync(media, { recursive: true, force: true });
  mkdirSync(media, { recursive: true });
  const missing = [];
  let done = 0;
  const queue = [...paths];
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (queue.length) {
      const p = queue.shift();
      let status;
      try {
        status = await download(from, p, join(media, decodeURIComponent(p).replace(/^\/content\//, '')));
      } catch (error) {
        status = error.message;
      }
      if (status) missing.push(`${p} (${status})`);
      if (++done % 50 === 0) log(`  ${done} of ${paths.length} files`);
    }
  }));
  log(`Copied ${paths.length - missing.length} of ${paths.length} files${missing.length ? `; missing on the old site: ${missing.length} (listed in missing-files.txt)` : ''}`);
  writeFileSync(join(backup, 'missing-files.txt'), missing.join('\n'));

  // For Ghost's importer: a zip per kind of file, without the content, then the content on its own. In a zip,
  // Ghost gives each file to every handler that takes its extension, whatever its folder (the files handler
  // takes images and audio too), and with the content in the same zip each handler rewrites the references
  // again: an image's became /content/files/images/…. Without the content nothing is rewritten, and on an
  // empty site each file keeps its path, which the content already uses (made relative here). The stray
  // copies the other handlers store (/content/files/images/…) aren't used.
  const zips = [];
  for (const kind of ['images', 'media', 'files']) {
    if (!existsSync(join(media, kind))) continue;
    const zipFile = join(backup, `${kind}.zip`);
    rmSync(zipFile, { force: true });
    execFileSync('zip', ['-qr', zipFile, kind], { cwd: media });
    zips.push(zipFile);
  }
  const content = relativeMedia(JSON.stringify(exportData), from);
  writeFileSync(join(backup, 'import.json'), content);

  // The new site: the theme first (an import doesn't need it, but its settings do), then the content
  log(`Uploading the theme ${theme.name}`);
  await to.upload('/themes/upload/', 'file', themeZip, `${theme.name}.zip`, 'application/zip');
  await to.fetch(`/themes/${theme.name}/activate/`, { method: 'PUT' });

  log('Deleting the new site\'s posts, pages and tags');
  await to.fetch('/db/', { method: 'DELETE' });
  for (const zipFile of zips) {
    log(`Importing ${zipFile.split('/').at(-1)}`);
    await to.upload('/db/', 'importfile', readFileSync(zipFile), zipFile.split('/').at(-1), 'application/zip');
  }
  // The files answer at their own paths before the content goes in (Ghost 6.78+ imports in the background).
  // A host that keeps uploads elsewhere (object storage, a CDN) would leave every reference broken.
  const sample = ['images', 'media', 'files'].map((kind) => paths.find((p) => p.startsWith(`/content/${kind}/`) && !missing.some((m) => m.startsWith(`${p} `)))).filter(Boolean);
  for (const p of sample) {
    let ok = false;
    for (let i = 0; i < 90 && !ok; i++) {
      ok = (await fetch(to.url + p, { method: 'HEAD' }).catch(() => null))?.ok;
      if (!ok) await new Promise((r) => setTimeout(r, 2000));
    }
    if (!ok) {
      throw new CommandError(`${p} doesn't answer on ${to.host} after the import: the site may keep its files elsewhere ` +
        '(object storage or a CDN), where the content\'s references wouldn\'t find them. The content wasn\'t imported.');
    }
  }
  log('Importing the content');
  const result = await to.upload('/db/', 'importfile', content, 'content.json', 'application/json');
  for (const problem of result?.problems || []) log(`  import: ${problem.message} ${problem.help || ''}`.trimEnd());
  const expected = { posts: 0, pages: 0 };
  for (const p of data.posts || []) expected[p.type === 'page' ? 'pages' : 'posts']++;
  const found = await waitForImport(to, expected);
  log(`Imported ${found.posts} posts and ${found.pages} pages`);
  // Ghost's importer tags every post it imports with #import-<date>; the old site's own stay
  const sourceTags = new Set((data.tags || []).map((t) => t.slug));
  for (const tag of (await to.fetch('/tags/?limit=all&filter=visibility:internal')).tags) {
    if (tag.slug.startsWith('hash-import-') && !sourceTags.has(tag.slug)) await to.fetch(`/tags/${tag.id}/`, { method: 'DELETE' });
  }

  log('Setting the site settings, theme settings, routes and redirects');
  const toSettings = Object.fromEntries((await to.fetch('/settings/')).settings.map((s) => [s.key, s.value]));
  const changed = SETTINGS
    .filter((key) => key in settings && key in toSettings)
    .map((key) => ({ key, value: moveUrls(settings[key], from, to) }))
    .filter(({ key, value }) => JSON.stringify(value) !== JSON.stringify(toSettings[key]));
  if (changed.length) await to.fetch('/settings/', { method: 'PUT', json: { settings: changed } });
  await to.fetch('/custom_theme_settings/', { method: 'PUT', json: {
    custom_theme_settings: themeSettings.map(({ key, value }) => ({ key, value: moveUrls(value, from, to) }))
  } });
  await to.upload('/settings/routes/yaml/', 'routes', routes, 'routes.yaml', 'application/yaml');
  if (redirects) {
    await to.upload('/redirects/upload/', 'redirects', redirects, redirectsName, redirectsName.endsWith('yaml') ? 'application/yaml' : 'application/json');
  }
  const tiersWrong = await copyTiers(from, to);

  // Check: counts, and every copied file answers on the new site
  const report = [];
  for (const [resource, filter] of [['posts', ''], ['pages', ''], ['tags', '&filter=visibility:[public,internal]']]) {
    const a = await from.total(resource, filter);
    const b = await to.total(resource, filter);
    report.push(`${resource} ${b}/${a}`);
    if (a !== b) log(`  ${resource}: ${a} on the old site, ${b} on the new one`);
  }
  const copied = paths.filter((p) => !missing.some((m) => m.startsWith(`${p} `)));
  const broken = [];
  const check = [...copied];
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (check.length) {
      const p = check.shift();
      const res = await fetch(to.url + p, { method: 'HEAD' }).catch(() => null);
      if (!res?.ok) broken.push(`${p} (${res?.status || 'no answer'})`);
    }
  }));
  writeFileSync(join(backup, 'broken-on-new-site.txt'), broken.join('\n'));
  log(`Done: ${report.join(', ')}; files ${copied.length - broken.length}/${copied.length} answer on ${to.host}` +
    `${broken.length ? ` (the others in broken-on-new-site.txt)` : ''}`);
  return { counts: report, missing: missing.length, broken: broken.length, tiersWrong };
}
