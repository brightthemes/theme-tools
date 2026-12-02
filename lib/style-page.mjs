/* -----------------------------------------------------------------------------
* The Style guide page (/style/): every card Ghost's editor offers that shows on
* a site, in its styles and layouts, the same on every Bright Themes demo
* (theme-tools demo writes it on every deploy, lib/demo.mjs).
* stylePage() returns the page's fields for the Admin API (title, slug, excerpt,
* feature image and Lexical content). Images come from Unsplash (fixed photo
* ids), media from MDN's and W3C's public samples, so nothing points to a demo.
* Left out: email-only cards (email, email call to action), the public preview
* divider (members-only posts), Transistor (a member's own podcast player) and
* card visibility (who sees a card, not how it looks).
----------------------------------------------------------------------------- */
// Unsplash photo ids and their sizes at 2000px wide (hills and waterfall are portrait)
const PHOTOS = {
  mountains: ['1506905925346-21bda4d32df4', 2000, 1333],
  valley: ['1469474968028-56623f02e42e', 2000, 1329],
  lake: ['1501785888041-af3ef285b470', 2000, 1333],
  forest: ['1441974231531-c6227db76b6e', 2000, 1332],
  fog: ['1470071459604-3b5ec3a7fe05', 2000, 1192],
  hills: ['1500530855697-b586d89ba3ee', 2000, 3000],
  trees: ['1447752875215-b2761acb3c5d', 2000, 1333],
  meadow: ['1472214103451-9374bd1c798e', 2000, 1334],
  waterfall: ['1433086966358-54859d0ed716', 2000, 3000],
  peak: ['1426604966848-d7adac402bff', 2000, 1333],
  woods: ['1418065460487-3e41a6c84dc5', 2000, 1334],
  field: ['1511593358241-7eea1f3c84e5', 2000, 1500],
  road: ['1494500764479-0c8f2919a3d8', 2000, 1333],
  ridge: ['1464822759023-fed622ff2c3b', 2000, 1333],
  autumn: ['1493246507139-91e8fad9978e', 2000, 1333],
  beach: ['1507525428034-b723cf961d3e', 2000, 1330],
  stars: ['1519681393784-d120267933ba', 2000, 1334],
};
const photo = (name) => `https://images.unsplash.com/photo-${PHOTOS[name][0]}?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&q=80&w=2000`;
// The width and height fields of a card, from the photo's size
const size = (name, w = 'width', h = 'height') => ({ [w]: PHOTOS[name][1], [h]: PHOTOS[name][2] });
const VIDEO = 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4';
const AUDIO = 'https://interactive-examples.mdn.mozilla.net/media/cc0-audio/t-rex-roar.mp3';
const PDF = 'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf';
const ALL = { web: { nonMember: true, memberSegment: 'status:free,status:-free' }, email: { memberSegment: 'status:free,status:-free' } };

/* Text ------------------------------------------------------------------ */
// Formats (Lexical bits): bold 1, italic 2, strikethrough 4, underline 8, code 16, subscript 32, superscript 64, highlight 128
const t = (text, format = 0) => ({ detail: 0, format, mode: 'normal', style: '', text, type: 'extended-text', version: 1 });
const a = (text, url) => ({ children: [t(text)], direction: null, format: '', indent: 0, type: 'link', version: 1, rel: null, target: null, title: null, url });
const block = (type, children, extra = {}) => ({ children: children.map((c) => (typeof c === 'string' ? t(c) : c)), direction: null, format: '', indent: 0, type, version: 1, ...extra });
const p = (...children) => block('paragraph', children);
const h = (tag, text) => block('extended-heading', [text], { tag });
const span = (text) => `<span style="white-space: pre-wrap;">${text}</span>`;
// A list: an item is a string, or [string, nested list]; a nested list is a list item of its own, right after its parent
const list = (type, items) => {
  const out = [];
  let value = 1;
  for (const item of items) {
    if (Array.isArray(item)) {
      out.push(block('listitem', [item[0]], { value: value++ }));
      out.push(block('listitem', [item[1]], { value }));
    } else out.push(block('listitem', [item], { value: value++ }));
  }
  return block('list', out, { listType: type, start: 1, tag: type === 'number' ? 'ol' : 'ul' });
};

/* Cards ----------------------------------------------------------------- */
const image = (name, o = {}) => ({ type: 'image', version: 1, src: photo(name), ...size(name), title: '', alt: '', caption: '', cardWidth: 'regular', href: '', ...o });
const gallery = (names, caption) => ({ type: 'gallery', version: 1, caption, images: names.map((n, i) => ({ src: photo(n), ...size(n), alt: '', fileName: `${n}.jpg`, row: Math.floor(i / 3) })) });
const callout = (backgroundColor, text, calloutEmoji = '💡') => ({ type: 'callout', version: 1, calloutText: `<p>${span(text)}</p>`, calloutEmoji, backgroundColor });
const cta = (o) => ({ type: 'call-to-action', version: 1, layout: 'minimal', alignment: 'left', textValue: '', showButton: true, showDividers: true, buttonText: 'Learn more', buttonUrl: '#',
  buttonColor: 'accent', buttonTextColor: '#FFFFFF', hasSponsorLabel: false, sponsorLabel: `<p>${span('SPONSORED')}</p>`, backgroundColor: 'grey', linkColor: 'text', imageUrl: '', imageWidth: null, imageHeight: null, visibility: ALL, ...o });
const header = (o) => ({ type: 'header', version: 2, size: 'small', style: 'dark', buttonEnabled: true, buttonUrl: '#', buttonText: 'Get started', header: 'A header card', subheader: 'A subheading under it',
  backgroundImageSrc: '', accentColor: '#FF1A75', alignment: 'center', backgroundColor: '#15171A', backgroundImageWidth: null, backgroundImageHeight: null, backgroundSize: 'cover', textColor: '#FFFFFF',
  buttonColor: '#FFFFFF', buttonTextColor: '#000000', layout: 'full', swapped: false, visibility: ALL, ...o });
const LIGHT = { style: 'light', backgroundColor: '#F0F0F0', textColor: '#15171A', buttonColor: '#15171A', buttonTextColor: '#FFFFFF' };
const signup = (o) => ({ type: 'signup', version: 1, alignment: 'left', backgroundColor: '#F0F0F0', backgroundImageSrc: '', backgroundSize: 'cover', textColor: '#000000', buttonColor: 'accent', buttonTextColor: '#FFFFFF',
  buttonText: 'Subscribe', disclaimer: span('No spam. Unsubscribe anytime.'), header: span('Sign up for new posts'), layout: 'wide', subheader: span('Get every new post by email.'),
  successMessage: 'Email sent! Check your inbox to complete your signup.', swapped: false, labels: [], ...o });
const product = (o) => ({ type: 'product', version: 1, productImageSrc: '', productImageWidth: null, productImageHeight: null, productImageAlt: '', productTitle: 'A product card',
  productDescription: '<p>A short description of the product.</p>', productRatingEnabled: false, productStarRating: 5, productButtonEnabled: false, productButton: 'Get it', productUrl: '#', visibility: ALL, ...o });
const bookmark = (thumbnail, caption = '') => ({ type: 'bookmark', version: 1, url: 'https://ghost.org/', caption, visibility: ALL, metadata: { icon: 'https://ghost.org/favicon.ico',
  title: 'Ghost: The best open source blog & newsletter platform', description: 'Beautiful, modern publishing with newsletters and premium subscriptions built in.', author: '', publisher: 'Ghost', thumbnail } });
const embed = (url, embedType, html, caption) => ({ type: 'embed', version: 1, url, embedType, html, metadata: {}, caption });
const video = (o) => ({ type: 'video', version: 1, src: VIDEO, caption: '', fileName: 'flower.mp4', mimeType: 'video/mp4', width: 1280, height: 720, duration: 5, thumbnailSrc: '',
  customThumbnailSrc: photo('meadow'), ...size('meadow', 'thumbnailWidth', 'thumbnailHeight'), cardWidth: 'regular', loop: false, visibility: ALL, ...o });
const audio = (o) => ({ type: 'audio', version: 1, duration: 4, mimeType: 'audio/mpeg', src: AUDIO, title: 'An audio card', thumbnailSrc: '', visibility: ALL, ...o });
const file = (o) => ({ type: 'file', version: 1, src: PDF, fileTitle: '', fileCaption: '', fileName: 'dummy.pdf', fileSize: 13312, visibility: ALL, ...o });
const code = (language, codeText, caption = '') => ({ type: 'codeblock', version: 1, code: codeText, language, caption });

/* The page -------------------------------------------------------------- */
const content = [
  p('This page shows how the theme styles text and every card Ghost’s editor offers, in their styles and layouts. Use it to see what your posts will look like.'),

  h('h2', 'Headings'),
  h('h2', 'Heading 2'), h('h3', 'Heading 3'), h('h4', 'Heading 4'), h('h5', 'Heading 5'), h('h6', 'Heading 6'),

  h('h2', 'Text'),
  p('A paragraph of body text, long enough to wrap onto several lines, so line length, line height and the space between paragraphs can be judged at a glance. Good themes are built on real content: long titles, short ones, posts without images, and every card the editor offers.'),
  p('Inline styles: ', t('bold', 1), ', ', t('italic', 2), ', ', t('bold italic', 3), ', ', t('underlined', 8), ', ', t('struck through', 4), ', ', t('highlighted', 128), ', ', t('inline code', 16), ', H', t('2', 32), 'O and E = mc', t('2', 64), ', and ', a('a link', '#'), '.'),
  list('bullet', ['A bulleted list item', ['An item with a nested list', list('bullet', ['A nested item', 'Another nested item'])], 'A long item that wraps onto a second line on narrow screens, to check how the lines after the first are indented']),
  list('number', ['A numbered list item', ['An item with a nested list', list('number', ['A nested item', 'Another nested item'])], 'A third item']),
  block('extended-quote', ['A blockquote: something worth quoting, long enough to wrap onto a second line on most screens.']),
  block('aside', ['An alternative blockquote: larger and centered, for a pull quote.']),
  { type: 'horizontalrule', version: 1 },

  h('h2', 'Images'),
  image('mountains', { caption: 'A regular image, as wide as the text, with a caption', alt: 'Mountains above the clouds' }),
  image('lake', { cardWidth: 'wide', caption: 'A wide image, wider than the text', alt: 'A lake between hills' }),
  image('fog', { cardWidth: 'full', caption: 'A full-width image, edge to edge', alt: 'Fog over a forest' }),
  image('meadow', { alt: 'A meadow at sunset' }),
  image('peak', { href: 'https://unsplash.com/', alt: 'A mountain peak', caption: 'A linked image: select it to open the link' }),
  image('ridge', { alt: 'A mountain ridge', caption: 'Photo from <a href="https://unsplash.com/">Unsplash</a>, as the editor’s Unsplash picker credits it' }),

  h('h2', 'Galleries'),
  gallery(['valley', 'forest'], 'A gallery of two images'),
  gallery(['hills', 'trees', 'waterfall'], 'A gallery of three images'),
  gallery(['peak', 'woods', 'field', 'road', 'ridge', 'autumn'], 'A gallery of six images, in two rows'),

  h('h2', 'Callouts'),
  callout('grey', 'A grey callout, for tips and notes.', '💡'),
  callout('white', 'A white callout, with a border.', '📝'),
  callout('blue', 'A blue callout.', 'ℹ️'),
  callout('green', 'A green callout.', '✅'),
  callout('yellow', 'A yellow callout.', '⚠️'),
  callout('red', 'A red callout.', '🚫'),
  callout('pink', 'A pink callout.', '🌸'),
  callout('purple', 'A purple callout.', '🔮'),
  callout('accent', 'A callout on the site’s accent color.', '⭐'),
  callout('grey', 'A callout without an emoji.', ''),

  h('h2', 'Calls to action'),
  cta({ textValue: `<p>${span('The minimal layout on grey, with a button.')}</p>` }),
  cta({ backgroundColor: 'none', textValue: `<p>${span('Without a background, between two dividers.')}</p>` }),
  cta({ backgroundColor: 'blue', imageUrl: photo('beach'), ...size('beach', 'imageWidth', 'imageHeight'), hasSponsorLabel: true, textValue: `<p>${span('On blue, with an image beside the text and a sponsor label.')}</p>` }),
  cta({ alignment: 'center', backgroundColor: 'green', linkColor: 'accent', showDividers: false, textValue: `<p>${span('Centered, with ')}<a href="#">${span('a link in the accent color')}</a>${span('.')}</p>` }),
  cta({ backgroundColor: 'white', showButton: false, showDividers: false, textValue: `<p>${span('Only text, without a button, on white.')}</p>` }),
  cta({ layout: 'immersive', alignment: 'center', backgroundColor: 'yellow', imageUrl: photo('field'), ...size('field', 'imageWidth', 'imageHeight'), textValue: `<p>${span('The immersive layout: the image above the centered text.')}</p>` }),
  cta({ backgroundColor: 'purple', buttonColor: '#000000', buttonTextColor: '#FFFFFF', showDividers: false, textValue: `<p>${span('On purple, with a black button.')}</p>` }),

  h('h2', 'Headers'),
  header({ layout: 'regular', header: 'A small header, dark', subheader: 'In the regular width' }),
  header({ ...LIGHT, size: 'medium', layout: 'wide', alignment: 'left', header: 'A medium header, light', subheader: 'Wide, aligned left' }),
  header({ size: 'large', style: 'accent', backgroundColor: 'accent', header: 'A large header on the accent color', subheader: 'Full width' }),
  header({ size: 'large', style: 'image', backgroundImageSrc: photo('stars'), ...size('stars', 'backgroundImageWidth', 'backgroundImageHeight'), header: 'A header over an image', subheader: 'With a background image' }),
  header({ ...LIGHT, layout: 'split', alignment: 'left', backgroundImageSrc: photo('autumn'), ...size('autumn', 'backgroundImageWidth', 'backgroundImageHeight'), header: 'A split header', subheader: 'The image beside the text' }),
  header({ ...LIGHT, layout: 'split', alignment: 'left', swapped: true, backgroundImageSrc: photo('woods'), ...size('woods', 'backgroundImageWidth', 'backgroundImageHeight'), header: 'A split header, swapped', subheader: 'The image on the other side' }),
  { type: 'header', version: 1, size: 'small', style: 'dark', buttonEnabled: true, buttonUrl: '#', buttonText: 'Read more', header: 'An older header card', subheader: 'The style of posts written before Ghost 5', backgroundImageSrc: '' },
  { type: 'header', version: 1, size: 'medium', style: 'image', buttonEnabled: false, buttonUrl: '', buttonText: '', header: 'An older header over an image', subheader: '', backgroundImageSrc: photo('hills') },

  h('h2', 'Sign up forms'),
  signup({ layout: 'regular', alignment: 'center' }),
  signup({ alignment: 'left', backgroundColor: 'accent', textColor: '#FFFFFF', buttonColor: '#FFFFFF', buttonTextColor: '#000000' }),
  signup({ layout: 'split', backgroundImageSrc: photo('valley'), header: span('A split sign up form') }),
  signup({ layout: 'split', swapped: true, backgroundImageSrc: photo('field'), buttonColor: '#15171A', header: span('Split, swapped, with a dark button') }),
  signup({ layout: 'full', alignment: 'center', backgroundImageSrc: photo('ridge'), textColor: '#FFFFFF', header: span('Over a background image') }),

  h('h2', 'Buttons'),
  { type: 'button', version: 1, buttonText: 'A centered button', alignment: 'center', buttonUrl: '#', visibility: ALL },
  { type: 'button', version: 1, buttonText: 'A left-aligned button', alignment: 'left', buttonUrl: '#', visibility: ALL },

  h('h2', 'Toggles'),
  { type: 'toggle', version: 1, heading: span('What is a toggle card?'), content: `<p>${span('A heading that opens to show more text: questions and answers, details, footnotes.')}</p>`, visibility: ALL },
  { type: 'toggle', version: 1, heading: span('Can a page have several?'), content: `<p>${span('Yes: each opens on its own.')}</p>`, visibility: ALL },

  h('h2', 'Products'),
  product({ productImageSrc: photo('trees'), ...size('trees', 'productImageWidth', 'productImageHeight'), productTitle: 'A product with an image', productRatingEnabled: true, productStarRating: 4, productButtonEnabled: true, productButton: 'Buy now' }),
  product({ productTitle: 'A product with a rating', productDescription: '<p>A rating, without an image or a button.</p>', productRatingEnabled: true, productStarRating: 5 }),
  product({ productTitle: 'A product without an image', productDescription: '<p>Only a title, a description and a button.</p>', productButtonEnabled: true }),

  h('h2', 'Bookmarks'),
  bookmark(photo('road'), 'A bookmark with a thumbnail and a caption'),
  bookmark(''),

  h('h2', 'Embeds'),
  embed('https://www.youtube.com/watch?v=aqz-KE-bpKQ', 'video', '<iframe width="560" height="315" src="https://www.youtube.com/embed/aqz-KE-bpKQ" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen title="Big Buck Bunny"></iframe>', 'YouTube'),
  embed('https://vimeo.com/76979871', 'video', '<iframe src="https://player.vimeo.com/video/76979871?app_id=122963" width="480" height="270" frameborder="0" allow="autoplay; fullscreen; picture-in-picture; clipboard-write" title="The New Vimeo Player"></iframe>', 'Vimeo'),
  embed('https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT', 'rich', '<iframe style="border-radius: 12px" width="100%" height="152" title="Spotify Embed" frameborder="0" allowfullscreen allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy" src="https://open.spotify.com/embed/track/4cOdK2wGLETKBW3PvgPWqT?utm_source=oembed"></iframe>', 'Spotify'),
  embed('https://soundcloud.com/forss/flickermood', 'rich', '<iframe width="100%" height="166" scrolling="no" frameborder="no" title="Flickermood by Forss" src="https://w.soundcloud.com/player/?url=https%3A%2F%2Fapi.soundcloud.com%2Ftracks%2F293&show_artwork=true"></iframe>', 'SoundCloud'),
  embed('https://codepen.io/team/codepen/pen/PNaGbb', 'rich', '<iframe height="300" style="width: 100%;" scrolling="no" title="A CodePen pen" src="https://codepen.io/team/codepen/embed/PNaGbb?default-tab=result" frameborder="no" loading="lazy" allowtransparency="true" allowfullscreen="true"></iframe>', 'CodePen'),
  embed('https://twitter.com/jack/status/20', 'twitter', '<blockquote class="twitter-tweet"><p lang="en" dir="ltr">just setting up my twttr</p>&mdash; jack (@jack) <a href="https://twitter.com/jack/status/20">March 21, 2006</a></blockquote><script async src="https://platform.twitter.com/widgets.js" charset="utf-8"></script>', 'An X post'),

  h('h2', 'Video, audio and files'),
  video({ caption: 'A video card, as wide as the text' }),
  video({ cardWidth: 'wide', loop: true, customThumbnailSrc: photo('lake'), ...size('lake', 'thumbnailWidth', 'thumbnailHeight'), caption: 'A wide video that loops' }),
  audio({ thumbnailSrc: photo('forest'), title: 'An audio card with a cover' }),
  audio({ title: 'An audio card without a cover' }),
  file({ fileTitle: 'A file card', fileCaption: 'A sample PDF to download' }),
  file({}),

  h('h2', 'Code'),
  code('javascript', "// A code card with a caption\nconst greet = (name) => `Hello, ${name}!`;\nconsole.log(greet('Ghost'));\n", 'A code card with a caption'),
  code('css', ':root {\n  --color-brand: #5544FF; /* A long line, to check that the card scrolls sideways instead of the page: the quick brown fox jumps over the lazy dog */\n}\n'),

  h('h2', 'Markdown and HTML'),
  { type: 'markdown', version: 1, markdown: '| Card | Use it for |\n|---|---|\n| Callout | Tips and notes |\n| Toggle | Questions and answers |\n| Product | Something to buy or recommend |\n\nA sentence with a footnote.[^1] Footnotes come only from the Markdown card.\n\n[^1]: The footnote, at the end of the card.\n' },
  { type: 'html', version: 1, html: '<div style="padding: 1.25rem; border: 2px dashed currentColor; border-radius: 8px; text-align: center;">An HTML card: anything the editor doesn’t offer</div>', visibility: ALL },
];

export function stylePage() {
  return {
    title: 'Style guide',
    slug: 'style',
    custom_excerpt: 'Every card Ghost’s editor offers, in its styles and layouts, as this theme shows it.',
    feature_image: photo('mountains'),
    lexical: JSON.stringify({ root: { children: content, direction: null, format: '', indent: 0, type: 'root', version: 1 } }),
  };
}
