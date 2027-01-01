import {
  formatDateLong,
  formatDateRfc822,
  formatMonthDay,
  type PostFrontmatter,
} from '../md/frontmatter.ts';
import type { Heading } from '../md/parser.ts';

export const SITE = {
  url: 'https://bnn.dev',
  name: 'bnn.dev',
  author: 'Bogdan Nikolov',
  tagline: 'Software engineer. Notes on systems, security, and life.',
  description:
    'Personal website and blog of Bogdan Nikolov. Software engineer sharing notes on systems, security, and life.',
  github: 'https://github.com/0xr3ngar',
  ogImage: '/og.jpg',
  lang: 'en',
} as const;

const SPECULATION_RULES = JSON.stringify({
  prefetch: [
    {
      tag: 'prefetch-nav',
      where: { and: [{ href_matches: '/*' }, { not: { href_matches: '/*.xml' } }] },
      eagerness: 'eager',
    },
  ],
  prerender: [
    {
      tag: 'prerender-nav',
      where: { and: [{ href_matches: '/*' }, { not: { href_matches: '/*.xml' } }] },
      eagerness: 'moderate',
    },
  ],
});

export interface CompiledPost extends PostFrontmatter {
  slug: string;
  html: string;
  headings: Heading[];
}

export interface EntryAssets {
  cssHref: string;
  faviconHref: string;
  jsHref?: string;
}

interface PageMeta {
  title: string;
  description: string;
  path: string;
  ogType: 'website' | 'article';
  publishedIso?: string;
  tags?: string[];
  noIndex?: boolean;
  jsonLd: Record<string, unknown>;
}

const GITHUB_SVG = `<svg viewBox="0 0 16 16" width="17" height="17" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z"/></svg>`;

const RSS_SVG = `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 11a9 9 0 0 1 9 9"/><path d="M4 4a16 16 0 0 1 16 16"/><circle cx="5" cy="19" r="1.2" fill="currentColor"/></svg>`;

const safeJsonLd = (obj: unknown) => JSON.stringify(obj).replace(/</g, '\\u003c');
const escapeXml = (str: string) =>
  str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

function renderDocument(meta: PageMeta, bodyHtml: string, assets: EntryAssets): string {
  const fullTitle = meta.title.includes(SITE.name) ? meta.title : `${meta.title} | ${SITE.name}`;
  const canonical = meta.path === '/' ? `${SITE.url}/` : `${SITE.url}${meta.path}`;
  const ogImage = `${SITE.url}${SITE.ogImage}`;

  const articleTags =
    meta.ogType === 'article' && meta.publishedIso
      ? `<meta property="article:published_time" content="${meta.publishedIso}">` +
        (meta.tags ?? []).map((t) => `<meta property="article:tag" content="${Bun.escapeHTML(t)}">`).join('')
      : '';

  const seoTags = meta.noIndex
    ? '<meta name="robots" content="noindex,follow">'
    : `<link rel="canonical" href="${Bun.escapeHTML(canonical)}">
  <meta property="og:title" content="${Bun.escapeHTML(fullTitle)}">
  <meta property="og:description" content="${Bun.escapeHTML(meta.description)}">
  <meta property="og:type" content="${meta.ogType}">
  <meta property="og:url" content="${Bun.escapeHTML(canonical)}">
  <meta property="og:site_name" content="${SITE.name}">
  <meta property="og:image" content="${Bun.escapeHTML(ogImage)}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="${Bun.escapeHTML(`${SITE.author} — ${SITE.tagline}`)}">
  ${articleTags}
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${Bun.escapeHTML(fullTitle)}">
  <meta name="twitter:description" content="${Bun.escapeHTML(meta.description)}">
  <meta name="twitter:image" content="${Bun.escapeHTML(ogImage)}">
  <meta name="twitter:image:alt" content="${Bun.escapeHTML(`${SITE.author} — ${SITE.tagline}`)}">
  <script type="application/ld+json">${safeJsonLd(meta.jsonLd)}</script>`;

  return `<!DOCTYPE html>
<html lang="${SITE.lang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="color-scheme" content="dark">
  <meta name="text-scale" content="scale">
  <title>${Bun.escapeHTML(fullTitle)}</title>
  <meta name="description" content="${Bun.escapeHTML(meta.description)}">
  <meta name="author" content="${Bun.escapeHTML(SITE.author)}">
  ${seoTags}
  <link rel="icon" type="image/svg+xml" href="${assets.faviconHref}">
  <link rel="alternate" type="application/rss+xml" title="${Bun.escapeHTML(SITE.author)} (${SITE.name})" href="${SITE.url}/rss.xml">
  <link rel="expect" href="#main-content" blocking="render">
  <link rel="stylesheet" href="${assets.cssHref}">
  <script type="speculationrules">${SPECULATION_RULES}</script>
  ${assets.jsHref ? `<script type="module" src="${assets.jsHref}"></script>` : ''}
</head>
<body>
  <a class="skip-link" href="#main-content">Skip to content</a>
  ${bodyHtml}
</body>
</html>`;
}

export function renderHomePage(posts: CompiledPost[], assets: EntryAssets): string {
  const byYear = Map.groupBy(posts, (post) => post.date.year);

  const sections = [...byYear.entries()]
    .map(([year, group]) => {
      const entries = group
        .map(
          (post) => `
            <li class="post-item">
              <a class="post-link" href="/blog/${Bun.escapeHTML(post.slug)}">
                <span class="post-row">
                  <span class="post-row-title">${Bun.escapeHTML(post.title)}</span>
                  <time class="post-row-date" datetime="${post.date.toString()}">${Bun.escapeHTML(formatMonthDay(post.date))}</time>
                </span>
                ${post.excerpt ? `<span class="post-row-excerpt">${Bun.escapeHTML(post.excerpt)}</span>` : ''}
              </a>
            </li>`,
        )
        .join('');

      return `
        <section class="year-group" aria-labelledby="year-${year}">
          <h2 id="year-${year}" class="year-label">${year}</h2>
          <ol class="post-list" role="list">${entries}</ol>
        </section>`;
    })
    .join('');

  const body = `<div class="shell">
    <header class="home-header">
      <div class="home-top">
        <h1 id="main-content" tabindex="-1" class="site-name">${Bun.escapeHTML(SITE.author)}</h1>
        <nav class="home-links" aria-label="Links">
          <a class="icon-link" href="${SITE.github}" target="_blank" rel="noopener noreferrer" aria-label="GitHub" title="GitHub">${GITHUB_SVG}</a>
          <a class="icon-link" href="/rss.xml" aria-label="RSS feed" title="RSS feed">${RSS_SVG}</a>
        </nav>
      </div>
      <p class="site-tagline">${Bun.escapeHTML(SITE.tagline)}</p>
    </header>
    <main class="writings">${sections}</main>
  </div>`;

  return renderDocument(
    {
      title: SITE.author,
      description: SITE.description,
      path: '/',
      ogType: 'website',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'Person',
        name: SITE.author,
        url: `${SITE.url}/`,
        description: SITE.description,
        sameAs: [SITE.github],
      },
    },
    body,
    { cssHref: assets.cssHref, faviconHref: assets.faviconHref },
  );
}

export function renderPostPage(post: CompiledPost, assets: EntryAssets): string {
  const hasToc = post.headings.length > 0;

  const tocRail = hasToc
    ? `<nav class="toc" aria-label="Table of contents">
        ${post.headings
          .map(
            (h, idx) =>
              `<a class="toc-bar toc-level-${h.level}" href="#${h.id}"${idx === 0 ? ' aria-current="true"' : ''}><span class="toc-label">${Bun.escapeHTML(h.text)}</span></a>`,
          )
          .join('')}
      </nav>`
    : '';

  const tocInline = hasToc
    ? `<details class="toc-inline">
        <summary>On this page</summary>
        <nav aria-label="Page outline">
          <ol role="list">
            ${post.headings.map((h) => `<li class="toc-level-${h.level}"><a href="#${h.id}">${Bun.escapeHTML(h.text)}</a></li>`).join('')}
          </ol>
        </nav>
      </details>`
    : '';

  const body = `<div class="scroll-progress" aria-hidden="true"></div>
  ${tocRail}
  <main class="shell">
    <article>
      <header class="post-header">
        <h1 id="main-content" tabindex="-1" class="post-title">${Bun.escapeHTML(post.title)}</h1>
        <div class="meta post-meta">
          <time datetime="${post.date.toString()}">${Bun.escapeHTML(formatDateLong(post.date))}</time>
          <span aria-hidden="true">\u00B7</span>
          <span>${Bun.escapeHTML(post.readTime)}</span>
        </div>
      </header>
      ${tocInline}
      <div class="prose">${post.html}</div>
    </article>
  </main>`;

  const iso = post.date.toString();

  return renderDocument(
    {
      title: post.title,
      description: post.excerpt || SITE.description,
      path: `/blog/${post.slug}`,
      ogType: 'article',
      publishedIso: `${iso}T00:00:00.000Z`,
      tags: post.tags,
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'Article',
        headline: post.title,
        mainEntityOfPage: { '@type': 'WebPage', '@id': `${SITE.url}/blog/${post.slug}` },
        author: { '@type': 'Person', name: SITE.author, url: `${SITE.url}/` },
        publisher: { '@type': 'Person', name: SITE.author, url: `${SITE.url}/` },
        datePublished: `${iso}T00:00:00.000Z`,
        ...(post.updated ? { dateModified: `${post.updated.toString()}T00:00:00.000Z` } : {}),
        description: post.excerpt || SITE.description,
        url: `${SITE.url}/blog/${post.slug}`,
        image: `${SITE.url}${SITE.ogImage}`,
        ...(post.tags.length > 0 ? { keywords: post.tags.join(', ') } : {}),
      },
    },
    body,
    assets,
  );
}

export function renderNotFoundPage(assets: EntryAssets): string {
  const body = `<div class="shell not-found-shell">
    <main>
      <h1 id="main-content" tabindex="-1" class="site-name">404</h1>
      <p class="site-tagline">The path you followed does not lead here. Perhaps it never existed, or it has already passed on.</p>
      <a class="meta-link not-found-home" href="/">Home</a>
    </main>
  </div>`;

  return renderDocument(
    {
      title: 'Page not found',
      description: 'The page you were looking for does not exist.',
      path: '/404',
      ogType: 'website',
      noIndex: true,
      jsonLd: { '@context': 'https://schema.org', '@type': 'WebPage', name: 'Page not found' },
    },
    body,
    { cssHref: assets.cssHref, faviconHref: assets.faviconHref },
  );
}

export function renderSitemap(posts: CompiledPost[]): string {
  const newest = posts[0]?.date.toString() ?? Temporal.Now.plainDateISO().toString();
  const urls = [
    { loc: `${SITE.url}/`, lastmod: newest, changefreq: 'weekly', priority: '1.0' },
    ...posts.map((p) => ({
      loc: `${SITE.url}/blog/${p.slug}`,
      lastmod: (p.updated ?? p.date).toString(),
      changefreq: 'yearly',
      priority: '0.8',
    })),
  ];

  const entries = urls
    .map(
      (u) => `  <url>
    <loc>${escapeXml(u.loc)}</loc>
    <lastmod>${u.lastmod}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`,
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<?xml-stylesheet type="text/xsl" href="/sitemap.xsl"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries}
</urlset>
`;
}

export function renderRss(posts: CompiledPost[]): string {
  const items = posts
    .map(
      (p) => `    <item>
      <title>${escapeXml(p.title)}</title>
      <link>${SITE.url}/blog/${escapeXml(p.slug)}</link>
      <guid isPermaLink="true">${SITE.url}/blog/${escapeXml(p.slug)}</guid>
      <pubDate>${formatDateRfc822(p.date)}</pubDate>
      <description>${escapeXml(p.excerpt)}</description>
    </item>`,
    )
    .join('\n');

  const lastBuild = posts[0] ? formatDateRfc822(posts[0].date) : new Date().toUTCString();

  return `<?xml version="1.0" encoding="UTF-8"?>
<?xml-stylesheet type="text/xsl" href="/rss.xsl"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(SITE.author)} (${SITE.name})</title>
    <link>${SITE.url}/</link>
    <atom:link href="${SITE.url}/rss.xml" rel="self" type="application/rss+xml"/>
    <description>${escapeXml(SITE.description)}</description>
    <language>${SITE.lang}</language>
    <lastBuildDate>${lastBuild}</lastBuildDate>
${items}
  </channel>
</rss>
`;
}

const XSL_BASE_CSS = `:root{color-scheme:dark;--bg:#101010;--surface:#1c1c1c;--border:#282828;--ink:#ededed;--muted:#9a9a9a;--subtle:#828282;--accent:#ffc799}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.65 ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;-webkit-font-smoothing:antialiased}.shell{width:min(100%,46rem);margin:0 auto;padding:clamp(3rem,8vh,5.5rem) clamp(1.25rem,4vw,2.5rem) 4rem}header{padding-bottom:1.5rem;border-bottom:1px solid var(--border);margin-bottom:1.75rem}h1{margin:0;font-size:1.5rem;font-weight:650;letter-spacing:-.025em}.tagline{margin:.45rem 0 0;font-size:.9375rem;color:var(--muted)}.notice{margin:1.25rem 0 0;padding:.85rem 1rem;background:var(--surface);border:1px solid var(--border);border-left:2px solid var(--accent);border-radius:0 8px 8px 0;font-size:.875rem;color:var(--muted)}.notice strong{color:var(--ink)}a{color:var(--accent);text-decoration:none}a:hover{text-decoration:underline}.back{display:inline-block;margin-bottom:1rem;font-size:.75rem;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--subtle)}.back:hover{color:var(--accent)}ol{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:.25rem}.item a{display:block;padding:.75rem .9rem;margin:0 -.9rem;border-radius:8px;color:inherit}.item a:hover{background:rgba(255,255,255,.04);text-decoration:none}.item a:hover .title{color:var(--accent)}.row{display:flex;align-items:baseline;justify-content:space-between;gap:1rem}.title{font-weight:500;color:var(--ink)}.date{flex-shrink:0;font-size:.8125rem;color:var(--subtle);font-variant-numeric:tabular-nums}.desc{display:block;margin-top:.25rem;font-size:.875rem;color:var(--muted)}table{width:100%;border-collapse:collapse;font-size:.9rem}th,td{padding:.65rem .75rem;text-align:left;border-bottom:1px solid var(--border)}th{font-size:.72rem;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}td.num{color:var(--subtle);font-variant-numeric:tabular-nums;white-space:nowrap}`;

export function renderRssXsl(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<xsl:stylesheet version="1.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform">
  <xsl:output method="html" encoding="UTF-8" indent="yes"/>
  <xsl:template match="/">
    <html lang="${SITE.lang}">
      <head>
        <meta charset="utf-8"/>
        <meta name="viewport" content="width=device-width,initial-scale=1"/>
        <meta name="color-scheme" content="dark"/>
        <title>RSS Feed | <xsl:value-of select="/rss/channel/title"/></title>
        <style>${XSL_BASE_CSS}</style>
      </head>
      <body>
        <div class="shell">
          <header>
            <a class="back" href="/">Back to ${escapeXml(SITE.name)}</a>
            <h1><xsl:value-of select="/rss/channel/title"/></h1>
            <p class="tagline"><xsl:value-of select="/rss/channel/description"/></p>
            <p class="notice"><strong>This is an RSS feed.</strong> Copy the URL from your browser's address bar and paste it into your RSS reader to subscribe.</p>
          </header>
          <main>
            <ol>
              <xsl:for-each select="/rss/channel/item">
                <li class="item">
                  <a>
                    <xsl:attribute name="href"><xsl:value-of select="link"/></xsl:attribute>
                    <span class="row">
                      <span class="title"><xsl:value-of select="title"/></span>
                      <span class="date"><xsl:value-of select="substring(pubDate, 1, 16)"/></span>
                    </span>
                    <xsl:if test="description != ''">
                      <span class="desc"><xsl:value-of select="description"/></span>
                    </xsl:if>
                  </a>
                </li>
              </xsl:for-each>
            </ol>
          </main>
        </div>
      </body>
    </html>
  </xsl:template>
</xsl:stylesheet>
`;
}

export function renderSitemapXsl(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<xsl:stylesheet version="1.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform" xmlns:sm="http://www.sitemaps.org/schemas/sitemap/0.9">
  <xsl:output method="html" encoding="UTF-8" indent="yes"/>
  <xsl:template match="/">
    <html lang="${SITE.lang}">
      <head>
        <meta charset="utf-8"/>
        <meta name="viewport" content="width=device-width,initial-scale=1"/>
        <meta name="color-scheme" content="dark"/>
        <title>Sitemap | ${escapeXml(SITE.name)}</title>
        <style>${XSL_BASE_CSS}</style>
      </head>
      <body>
        <div class="shell">
          <header>
            <a class="back" href="/">Back to ${escapeXml(SITE.name)}</a>
            <h1>Sitemap</h1>
            <p class="tagline">XML sitemap for ${escapeXml(SITE.name)} (<xsl:value-of select="count(sm:urlset/sm:url)"/> URLs).</p>
          </header>
          <main>
            <table>
              <thead>
                <tr>
                  <th>URL</th>
                  <th>Last Modified</th>
                  <th>Priority</th>
                </tr>
              </thead>
              <tbody>
                <xsl:for-each select="sm:urlset/sm:url">
                  <tr>
                    <td>
                      <a>
                        <xsl:attribute name="href"><xsl:value-of select="sm:loc"/></xsl:attribute>
                        <xsl:value-of select="sm:loc"/>
                      </a>
                    </td>
                    <td class="num"><xsl:value-of select="sm:lastmod"/></td>
                    <td class="num"><xsl:value-of select="sm:priority"/></td>
                  </tr>
                </xsl:for-each>
              </tbody>
            </table>
          </main>
        </div>
      </body>
    </html>
  </xsl:template>
</xsl:stylesheet>
`;
}

export const renderRobots = () => `User-agent: *\nAllow: /\n\nSitemap: ${SITE.url}/sitemap.xml\n`;
export const renderRedirects = () => `/blog / 301\n/blog/ / 301\n`;

export function renderHeaders(hashes: { styleHashes: string[]; scriptHashes: string[] }): string {
  const styleSrc = ["'self'", ...hashes.styleHashes.map((h) => `'sha256-${h}'`)].join(' ');
  const scriptSrc = ["'self'", ...hashes.scriptHashes.map((h) => `'sha256-${h}'`), "'inline-speculation-rules'"].join(' ');

  const csp = [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    `style-src ${styleSrc}`,
    "img-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
    "require-trusted-types-for 'script'",
  ].join('; ');

  return `/*
  Content-Security-Policy: ${csp}
  X-Frame-Options: DENY
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), geolocation=(), microphone=()
  Cross-Origin-Opener-Policy: same-origin-allow-popups
  Cross-Origin-Resource-Policy: same-origin
  Strict-Transport-Security: max-age=31536000; includeSubDomains

/*.xml
  ! Content-Security-Policy
  Content-Type: application/xml; charset=utf-8

/*.xsl
  ! Content-Security-Policy
  Content-Type: application/xml; charset=utf-8
`;
}
