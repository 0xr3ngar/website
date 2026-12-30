import { expect, test } from 'bun:test';
import { formatDateShort, parseFrontmatter } from './frontmatter.ts';
import { renderMarkdown } from './parser.ts';

test('frontmatter parses YAML and Temporal.PlainDate without UTC drift', () => {
  const { frontmatter, body } = parseFrontmatter('---\r\ntitle: "John 13:7"\r\ndate: "January 26, 2026"\r\ntags: ["Faith"]\r\n---\r\n\r\nBody text.');
  expect(frontmatter.date.toString()).toBe('2026-01-26');
  expect(formatDateShort(frontmatter.date)).toBe('26 Jan 2026');
  expect(frontmatter.tags).toEqual(['Faith']);
  expect(body).toBe('Body text.');
});

test('headings wrap in scrollspy sections with deduplicated TOC slugs', () => {
  const { html, headings } = renderMarkdown('## Part\n\n### Sub\n\n## Part');
  expect(headings).toEqual([
    { id: 'part', text: 'Part', level: 2 },
    { id: 'sub', text: 'Sub', level: 3 },
    { id: 'part-1', text: 'Part', level: 2 },
  ]);
  expect(html).toContain('<section id="part" tabindex="-1">');
  expect(html).toContain('command="--copy-link" commandfor="part"');
});

test('code blocks highlight Vesper tokens and wire copy commands', () => {
  const { html } = renderMarkdown('```ts\nconst s = "hi";\n```');
  expect(html).toContain('<span class="tok-k">const</span>');
  expect(html).toContain('<span class="tok-s">&quot;hi&quot;</span>');
  expect(html).toContain('command="--copy" commandfor="code-1"');
});

test('GFM tables, task lists, and titled images emit accessible markup', () => {
  const md = '| A | B |\n| :--- | ---: |\n| `x` | 1 |\n\n- [x] Done\n\n![Alt](/og.jpg "Cap")';
  const { html } = renderMarkdown(md, new Map([['/og.jpg', { width: 1200, height: 630 }]]));
  expect(html).toContain('data-label="B"');
  expect(html).toContain('class="task-item"');
  expect(html).toContain('<figure><img src="/og.jpg" alt="Alt" width="1200" height="630" loading="lazy" decoding="async"><figcaption>Cap</figcaption></figure>');
});

test('raw HTML, inline code, and javascript URLs are escaped safely', () => {
  const { html } = renderMarkdown('<script>x()</script> `<tag>` [bad](javascript:alert(1))');
  expect(html).not.toContain('<script>');
  expect(html).toContain('<code>&lt;tag&gt;</code>');
  expect(html).not.toContain('javascript:');
});
