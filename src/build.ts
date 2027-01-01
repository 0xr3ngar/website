import { cp, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { parseFrontmatter } from './md/frontmatter.ts';
import { renderMarkdown, type ImageSize } from './md/parser.ts';
import {
  SITE,
  renderHeaders,
  renderHomePage,
  renderNotFoundPage,
  renderPostPage,
  renderRedirects,
  renderRobots,
  renderRss,
  renderRssCss,
  renderSitemap,
  renderSitemapCss,
  type CompiledPost,
} from './site/templates.ts';

const sha256 = (s: string | Uint8Array) => new Bun.CryptoHasher('sha256').update(s).digest('base64');
const sha256Hex = (s: Uint8Array) => new Bun.CryptoHasher('sha256').update(s).digest('hex');
const toRel = (from: string, to: string) => relative(from, to).replace(/\\/g, '/');

const ogBytes = await Bun.file(join('public', SITE.ogImage.slice(1))).bytes();
const ogImageHref = `${SITE.ogImage}?v=${sha256Hex(ogBytes).slice(0, 8)}`;

const imageSizes = new Map<string, ImageSize>();
for await (const rel of new Bun.Glob('**/*.{png,jpg,jpeg,webp,avif,gif}').scan('public')) {
  const { width, height } = await new Bun.Image(join('public', rel)).metadata();
  imageSizes.set(`/${rel.replace(/\\/g, '/')}`, { width, height });
}

const posts: CompiledPost[] = [];
for await (const file of new Bun.Glob('*.md').scan('writings')) {
  const { frontmatter, body } = parseFrontmatter(await Bun.file(join('writings', file)).text());
  if (frontmatter.draft && process.env.INCLUDE_DRAFTS !== '1') continue;
  const { html, headings } = renderMarkdown(body, imageSizes);
  posts.push({ slug: file.slice(0, -3), html, headings, ...frontmatter });
}
posts.sort((a, b) => Temporal.PlainDate.compare(b.date, a.date) || a.slug.localeCompare(b.slug));

await mkdir('dist', { recursive: true });

const stage = await mkdtemp(join(tmpdir(), 'bnn-'));
const css = join(process.cwd(), 'src', 'site', 'styles.css');
const js = join(process.cwd(), 'src', 'site', 'client.ts');
const favicon = join(process.cwd(), 'public', 'favicon.svg');

const pages = [
  {
    stagePath: join(stage, 'index.html'),
    distPath: join('dist', 'index.html'),
    html: renderHomePage(posts, { cssHref: toRel(stage, css), faviconHref: toRel(stage, favicon), ogImageHref }),
  },
  {
    stagePath: join(stage, '404.html'),
    distPath: join('dist', '404.html'),
    html: renderNotFoundPage({ cssHref: toRel(stage, css), faviconHref: toRel(stage, favicon) }),
  },
  ...posts.map((post) => {
    const dir = join(stage, 'blog', post.slug);
    return {
      stagePath: join(dir, 'index.html'),
      distPath: join('dist', 'blog', post.slug, 'index.html'),
      html: renderPostPage(post, {
        cssHref: toRel(dir, css),
        faviconHref: toRel(dir, favicon),
        jsHref: toRel(dir, js),
        ogImageHref,
      }),
    };
  }),
];

const styleHashes = new Set<string>();
const scriptHashes = new Set<string>();

try {
  await Promise.all(pages.map((p) => Bun.write(p.stagePath, p.html)));
  for (const page of pages) {
    const built = await Bun.build({ entrypoints: [page.stagePath], compile: true, target: 'browser', minify: true });
    if (!built.success) throw new Error(built.logs.map((l) => l.message).join('\n'));
    const html = (await built.outputs[0].text()).replace(/<script type="module"><\/script>/g, '');
    for (const m of html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)) styleHashes.add(sha256(m[1]));
    for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
      if (!m[1].includes('application/ld+json') && m[2]) scriptHashes.add(sha256(m[2]));
    }
    await Bun.write(page.distPath, html);
  }
} finally {
  await rm(stage, { recursive: true, force: true });
}

await Promise.all([
  cp('public', 'dist', { recursive: true }),
  Bun.write('dist/sitemap.xml', renderSitemap(posts)),
  Bun.write('dist/sitemap.css', renderSitemapCss()),
  Bun.write('dist/rss.xml', renderRss(posts)),
  Bun.write('dist/rss.css', renderRssCss()),
  Bun.write('dist/robots.txt', renderRobots()),
  Bun.write('dist/_redirects', renderRedirects()),
  Bun.write('dist/_headers', renderHeaders({ styleHashes: [...styleHashes], scriptHashes: [...scriptHashes] })),
]);
