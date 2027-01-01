import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { formatDateLong, parseFrontmatter } from './md/frontmatter.ts';
import { SITE } from './site/templates.ts';

interface OgCard {
  outPath: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  footerLeft: string;
  tags: string[];
}

function findBrowser(): string {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter((p): p is string => Boolean(p));

  for (const path of candidates) {
    if (Bun.file(path).size > 0) return path;
  }
  throw new Error('No Chromium-based browser found. Set CHROME_PATH to generate OG images.');
}

function renderOgHtml(card: OgCard): string {
  const tagsHtml = card.tags
    .map((t) => `<span class="tag">${Bun.escapeHTML(t)}</span>`)
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1200px;
    height: 630px;
    overflow: hidden;
    background: #101010;
    color: #ededed;
    font-family: 'Segoe UI', system-ui, -apple-system, BlinkMacSystemFont, Roboto, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .canvas {
    position: relative;
    width: 1200px;
    height: 630px;
    padding: 32px;
    background:
      radial-gradient(640px circle at 92% 8%, rgba(255, 199, 153, 0.09), transparent 62%),
      radial-gradient(460px circle at 10% 94%, rgba(153, 255, 228, 0.04), transparent 60%),
      #101010;
  }
  .frame {
    width: 100%;
    height: 100%;
    padding: 48px 58px;
    border-radius: 18px;
    background: rgba(24, 24, 24, 0.72);
    border: 1px solid #262626;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }
  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 14px;
  }
  .badge {
    width: 40px;
    height: 40px;
    border-radius: 10px;
    background: #101010;
    border: 1px solid #2a2a2a;
    display: flex;
    align-items: center;
    justify-content: center;
    font-family: 'Cascadia Code', ui-monospace, Consolas, monospace;
    font-size: 15px;
    font-weight: 700;
    letter-spacing: 0.4px;
    color: #ffc799;
  }
  .domain {
    font-size: 21px;
    font-weight: 600;
    letter-spacing: -0.02em;
    color: #ededed;
  }
  .eyebrow {
    font-size: 14px;
    font-weight: 600;
    letter-spacing: 0.11em;
    text-transform: uppercase;
    color: #8b8b8b;
  }
  .center {
    display: flex;
    flex-direction: column;
    gap: 20px;
    max-width: 960px;
  }
  .bar {
    width: 56px;
    height: 3px;
    border-radius: 99px;
    background: #ffc799;
  }
  h1 {
    font-size: 62px;
    font-weight: 700;
    line-height: 1.1;
    letter-spacing: -0.035em;
    color: #f4f4f4;
    text-wrap: balance;
  }
  .subtitle {
    font-size: 25px;
    line-height: 1.48;
    color: #9e9e9e;
    max-width: 860px;
    text-wrap: pretty;
  }
  .bottom {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-top: 22px;
    border-top: 1px solid #242424;
  }
  .author {
    font-size: 19px;
    font-weight: 500;
    letter-spacing: -0.01em;
    color: #d8d8d8;
  }
  .tags {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .tag {
    padding: 6px 14px;
    border-radius: 99px;
    background: #141414;
    border: 1px solid #2a2a2a;
    font-size: 13px;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #ffc799;
  }
</style>
</head>
<body>
  <div class="canvas">
    <div class="frame">
      <div class="top">
        <div class="brand">
          <div class="badge">bnn</div>
          <span class="domain">${Bun.escapeHTML(SITE.name)}</span>
        </div>
        <div class="eyebrow">${Bun.escapeHTML(card.eyebrow)}</div>
      </div>
      <div class="center">
        <div class="bar"></div>
        <h1>${Bun.escapeHTML(card.title)}</h1>
        <p class="subtitle">${Bun.escapeHTML(card.subtitle)}</p>
      </div>
      <div class="bottom">
        <div class="author">${Bun.escapeHTML(card.footerLeft)}</div>
        <div class="tags">${tagsHtml}</div>
      </div>
    </div>
  </div>
</body>
</html>`;
}

const browser = findBrowser();
await mkdir(join('public', 'og'), { recursive: true });

const cards: OgCard[] = [
  {
    outPath: resolve('public', 'og.png'),
    eyebrow: 'Personal Website & Blog',
    title: SITE.author,
    subtitle: SITE.tagline,
    footerLeft: SITE.url.replace(/^https?:\/\//, ''),
    tags: ['Systems', 'Security', 'Life'],
  },
];

for await (const file of new Bun.Glob('*.md').scan('writings')) {
  const { frontmatter } = parseFrontmatter(await Bun.file(join('writings', file)).text());
  if (frontmatter.draft) continue;
  const slug = file.slice(0, -3);
  cards.push({
    outPath: resolve('public', 'og', `${slug}.png`),
    eyebrow: `${formatDateLong(frontmatter.date)}  ·  ${frontmatter.readTime}`,
    title: frontmatter.title,
    subtitle: frontmatter.excerpt || SITE.tagline,
    footerLeft: SITE.author,
    tags: frontmatter.tags,
  });
}

const stage = await mkdtemp(join(tmpdir(), 'bnn-og-'));
try {
  for (const card of cards) {
    const htmlPath = join(stage, 'card.html');
    await Bun.write(htmlPath, renderOgHtml(card));
    const fileUrl = `file:///${htmlPath.replace(/\\/g, '/')}`;
    const proc = Bun.spawnSync([
      browser,
      '--headless=new',
      '--disable-gpu',
      '--hide-scrollbars',
      '--window-size=1200,630',
      '--force-device-scale-factor=1',
      `--screenshot=${card.outPath}`,
      fileUrl,
    ]);
    if (proc.exitCode !== 0) {
      throw new Error(`Failed rendering ${card.outPath}: ${proc.stderr.toString()}`);
    }
    const meta = await new Bun.Image(card.outPath).metadata();
    console.log(`Generated ${card.outPath} (${meta.width}x${meta.height})`);
  }
} finally {
  await rm(stage, { recursive: true, force: true });
}
