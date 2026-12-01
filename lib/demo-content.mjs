// Builds demo/demo-content.json, the buyers' demo content: a Ghost import file of the pages a theme reads
// (home page and site-wide sections) and the pages its page templates run on. It's a starting point, not a
// finished site: every page says it's demo content and links to its own editor (/<slug>/edit/).
//
// The pages come from demo/demo-content.mjs in the theme, which exports a function: it gets the helpers below
// and returns the pages, each { slug, title, excerpt, template, image, alt, caption, tags, body }:
//   template  the page template's name without custom-template- (signup, archive…)
//   image     the feature image's URL (unsplash() or placeholder()), with alt and caption (HTML)
//   tags      tag slugs (the first is the primary tag), or internal tags by name (#cta); `news` is the tag a new
//             Ghost site has
//   meta_description, canonical_url  for themes that read them (a button's label, a link)
//   body      Ghost editor cards and paragraphs, from the helpers
// Pages only, no posts. Ids come from the theme's name and the slug, so the file is the same on every build.
import { createHash } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { root, themePackage } from './config.mjs';

const escape = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Text runs: a string, or one of these
const b = (text) => ({ text, format: 1 });
const i = (text) => ({ text, format: 2 });
const mark = (text) => ({ text, format: 128 });
const a = (text, url) => ({ text, url });
const br = { br: true };
const edit = (slug, text = 'Edit this content') => a(text, `/${slug}/edit/`);
const runs = (list) => list.map((r) => (typeof r === 'string' ? { text: r, format: 0 } : r));

// Runs as the editor's lexical nodes
const textNode = (text, format = 0) => ({ detail: 0, format, mode: 'normal', style: '', text, type: 'extended-text', version: 1 });
const inline = (list) => runs(list).map((r) => r.br ? { type: 'linebreak', version: 1 }
  : r.url ? { children: [textNode(r.text, r.format || 0)], direction: 'ltr', format: '', indent: 0, type: 'link', version: 1, rel: null, target: null, title: null, url: r.url }
    : textNode(r.text, r.format));
// Runs as the HTML Ghost's cards store (their text fields)
const html = (list) => runs(list).map((r) => {
  if (r.br) return '<br>';
  const span = `<span style="white-space: pre-wrap;">${escape(r.text)}</span>`;
  const styled = r.format === 1 ? `<b><strong style="white-space: pre-wrap;">${escape(r.text)}</strong></b>`
    : r.format === 2 ? `<i><em class="italic" style="white-space: pre-wrap;">${escape(r.text)}</em></i>` : span;
  // Links underlined: some cards (Signup) show links like plain text
  return r.url ? `<a href="${escape(r.url)}"><u>${styled}</u></a>` : styled;
}).join('');
// Paragraphs for a card's HTML field: an array of run arrays (one per paragraph), or one run array, or a string
const paragraphs = (value) => {
  const list = typeof value === 'string' ? [[value]] : Array.isArray(value[0]) ? value : [value];
  return list.map((r) => `<p>${html(r)}</p>`).join('');
};

// Blocks
const p = (...list) => ({ children: inline(list), direction: 'ltr', format: '', indent: 0, type: 'paragraph', version: 1 });
const heading = (text, tag = 'h2') => ({ children: inline([text]), direction: 'ltr', format: '', indent: 0, type: 'extended-heading', version: 1, tag });
const list = (...items) => ({
  children: items.map((item, n) => ({ children: inline([].concat(item)), direction: 'ltr', format: '', indent: 0, type: 'listitem', version: 1, value: n + 1 })),
  direction: 'ltr', format: '', indent: 0, type: 'list', version: 1, listType: 'bullet', start: 1, tag: 'ul',
});
const button = (text, url, alignment = 'left') => ({ type: 'button', version: 1, buttonText: text, alignment, buttonUrl: url });
const callout = (text, { emoji = '', background = 'grey' } = {}) => ({ type: 'callout', version: 1, calloutText: paragraphs(text), calloutEmoji: emoji, backgroundColor: background });
const cta = ({ text, button: btn, image = '', imageWidth = null, imageHeight = null, background = 'grey', layout = 'minimal', alignment = 'left', label, visibility, linkColor = 'accent' }) => ({
  type: 'call-to-action', version: 1, layout, alignment, textValue: paragraphs(text),
  showButton: !!btn, buttonText: btn?.text || '', buttonUrl: btn?.url || '', buttonColor: 'accent', buttonTextColor: '#ffffff',
  showDividers: false, hasSponsorLabel: !!label, sponsorLabel: label ? paragraphs(label) : '',
  backgroundColor: background, linkColor, imageUrl: image, imageWidth, imageHeight,
  ...(visibility ? { visibility } : {}),
});
const product = ({ title, description, image = '', imageWidth = 160, imageHeight = 160, rating = 0 }) => ({
  type: 'product', version: 1, productImageSrc: image, productImageWidth: imageWidth, productImageHeight: imageHeight, productImageAlt: '',
  productTitle: html([].concat(title)), productDescription: paragraphs(description), productRatingEnabled: !!rating, productStarRating: rating || 5,
  productButtonEnabled: false, productButton: '', productUrl: '',
});
const toggle = (headingText, content) => ({ type: 'toggle', version: 1, heading: html([headingText]), content: paragraphs(content) });
const image = ({ src, alt = '', width = 1200, height = 800, caption, href = '' }) => ({
  type: 'image', version: 1, src, width, height, title: '', alt, caption: caption ? html([].concat(caption)) : '', cardWidth: 'regular', href,
});
const gallery = (images) => ({
  type: 'gallery', version: 1, caption: '',
  images: images.map((img, n) => ({ row: Math.floor(n / 3), src: img.src, width: img.width || 1200, height: img.height || 800, fileName: img.src.split('/').pop().split('?')[0], alt: img.alt || '', caption: '', href: img.href || '' })),
});
const signup = ({ header, subheader = '', buttonText = 'Subscribe', layout = 'wide', alignment = 'center', background = 'transparent', disclaimer = '' }) => ({
  type: 'signup', version: 1, layout, alignment, backgroundColor: background, backgroundImageSrc: '', backgroundSize: 'cover',
  textColor: '', buttonColor: 'accent', buttonTextColor: '#ffffff', buttonText, header: html([].concat(header)), subheader: html([].concat(subheader)),
  disclaimer: disclaimer ? html([disclaimer]) : '', labels: [], successMessage: 'Email sent! Check your inbox to complete your signup.', swapped: false,
});

// Images: a photo from Unsplash (its id, photo-…), or a grey placeholder with a word on it (placehold.co)
const unsplash = (photo) => `https://images.unsplash.com/${photo}?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&q=80&w=2000`;
const placeholder = (width, height, text = '') => `https://placehold.co/${width}x${height}/eeeeee/888888.svg${text ? `?text=${encodeURIComponent(text).replace(/%20/g, '+')}` : ''}`;

export const helpers = { b, i, mark, a, br, edit, p, heading, list, button, callout, cta, product, toggle, image, gallery, signup, unsplash, placeholder };

const lexical = (blocks) => JSON.stringify({
  root: { children: blocks.length ? blocks : [p()], direction: 'ltr', format: '', indent: 0, type: 'root', version: 1 },
});

export async function demoContent() {
  const source = join(root, 'demo', 'demo-content.mjs');
  if (!existsSync(source)) throw new Error('No demo/demo-content.mjs: nothing to build');
  const theme = themePackage().name;
  const pages = (await import(pathToFileURL(source).href)).default(helpers);
  const id = (key) => createHash('sha1').update(`${theme}:${key}`).digest('hex').slice(0, 24);

  const slugs = new Set();
  for (const page of pages) {
    if (!page.slug || !page.title) throw new Error(`A page without a slug or title: ${JSON.stringify(page).slice(0, 100)}`);
    if (slugs.has(page.slug)) throw new Error(`Two pages with the slug ${page.slug}`);
    slugs.add(page.slug);
    if (page.excerpt && page.excerpt.length > 300) throw new Error(`${page.slug}: the excerpt is over Ghost's 300 characters`);
  }

  const now = '2026-01-01T00:00:00.000Z';
  const tagSlugs = [...new Set(pages.flatMap((page) => page.tags || []))];
  const data = {
    posts: pages.map((page) => ({
      id: id(page.slug),
      title: page.title,
      slug: page.slug,
      lexical: lexical(page.body || []),
      feature_image: page.image || null,
      featured: 0,
      type: 'page',
      status: 'published',
      visibility: 'public',
      custom_excerpt: page.excerpt || null,
      custom_template: page.template ? `custom-template-${page.template}` : null,
      canonical_url: page.canonical_url || null,
      show_title_and_feature_image: 1,
      created_at: now,
      updated_at: now,
      published_at: now,
    })),
    posts_meta: pages.filter((page) => page.alt || page.caption || page.meta_description).map((page) => ({
      id: id(`${page.slug}:meta`),
      post_id: id(page.slug),
      feature_image_alt: page.alt || null,
      feature_image_caption: page.caption || null,
      meta_description: page.meta_description || null,
    })),
    tags: tagSlugs.map((slug) => slug.startsWith('#')
      ? { id: id(`tag:${slug}`), name: slug, slug: `hash-${slug.slice(1)}`, visibility: 'internal' }
      : { id: id(`tag:${slug}`), name: slug.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase()), slug, visibility: 'public' }),
    posts_tags: pages.flatMap((page) => (page.tags || []).map((slug, n) => ({
      id: id(`${page.slug}:tag:${slug}`), post_id: id(page.slug), tag_id: id(`tag:${slug}`), sort_order: n,
    }))),
  };
  const out = join(root, 'demo', 'demo-content.json');
  writeFileSync(out, JSON.stringify({ db: [{ meta: { exported_on: Date.parse(now), version: '6.0.0' }, data }] }, null, 2) + '\n');
  console.log(`demo/demo-content.json: ${pages.length} pages (${pages.map((page) => page.slug).join(', ')})`);
}
