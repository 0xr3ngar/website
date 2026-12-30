import { highlightCode } from './highlight.ts';

export interface Heading {
  id: string;
  text: string;
  level: 2 | 3;
}

export interface ImageSize {
  width: number;
  height: number;
}

export interface RenderedMarkdown {
  html: string;
  headings: Heading[];
}

const CHECK_ICON_SVG =
  '<svg class="icon-check" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<path d="M4 12l5 5L20 6"/>' +
  '</svg>';

const LINK_ICON_SVG =
  '<svg class="icon-copy" viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">' +
  '<path d="M14.851 11.923c-.179-.641-.521-1.246-1.025-1.749-1.562-1.562-4.095-1.563-5.657 0l-4.998 4.998c-1.562 1.563-1.563 4.095 0 5.657 1.562 1.563 4.096 1.561 5.656 0l3.842-3.841.333.009c.404 0 .802-.04 1.189-.117l-4.657 4.656c-.975.976-2.255 1.464-3.535 1.464-1.28 0-2.56-.488-3.535-1.464-1.952-1.951-1.952-5.12 0-7.071l4.998-4.998c.975-.976 2.256-1.464 3.536-1.464 1.279 0 2.56.488 3.535 1.464.493.493.861 1.063 1.105 1.672l-.787.784zm-5.703.147c.178.643.521 1.25 1.026 1.756 1.562 1.563 4.096 1.561 5.656 0l4.999-4.998c1.563-1.562 1.563-4.095 0-5.657-1.562-1.562-4.095-1.563-5.657 0l-3.841 3.841-.333-.009c-.404 0-.802.04-1.189.117l4.656-4.656c.975-.976 2.256-1.464 3.536-1.464 1.279 0 2.56.488 3.535 1.464 1.951 1.951 1.951 5.119 0 7.071l-4.999 4.998c-.975.976-2.255 1.464-3.535 1.464-1.28 0-2.56-.488-3.535-1.464-.494-.495-.863-1.067-1.107-1.678l.788-.785z"/>' +
  '</svg>' +
  CHECK_ICON_SVG;

const COPY_ICON_SVG =
  '<svg class="icon-copy" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>' +
  '</svg>' +
  CHECK_ICON_SVG;

function sanitizeUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^(\/|#|\.\.?\/)/.test(trimmed)) return trimmed;
  const scheme = /^([A-Za-z][A-Za-z0-9+.-]*):/.exec(trimmed);
  if (!scheme) return trimmed;
  const proto = scheme[1].toLowerCase();
  return proto === 'https' || proto === 'http' || proto === 'mailto' ? trimmed : null;
}

function unescapeHtml(html: string): string {
  return html
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function stripTags(html: string): string {
  return unescapeHtml(html.replace(/<[^>]+>/g, '')).trim();
}

export function renderMarkdown(
  markdown: string,
  imageSizes: ReadonlyMap<string, ImageSize> = new Map(),
): RenderedMarkdown {
  const headings: Heading[] = [];
  let openH2 = false;
  let openH3 = false;
  let codeIndex = 0;
  let colHeaders: string[] = [];
  let colIndex = 0;

  const closeH3 = () => (openH3 ? ((openH3 = false), '</section>') : '');
  const closeH2 = () => closeH3() + (openH2 ? ((openH2 = false), '</section>') : '');

  const rawHtml = Bun.markdown.render(
    markdown,
    {
      heading(children, meta) {
        const id = meta.id || 'section';
        const plain = stripTags(children);
        if (meta.level === 2 || meta.level === 3) {
          headings.push({ id, text: plain, level: meta.level });
          const prefix = meta.level === 2 ? closeH2() : closeH3();
          if (meta.level === 2) openH2 = true;
          else openH3 = true;
          const anchor =
            `<span class="copy copy-anchor">` +
            `<button type="button" class="copy-button heading-anchor" command="--copy-link" commandfor="${id}" aria-label="Copy link to section: ${Bun.escapeHTML(plain)}">${LINK_ICON_SVG}</button>` +
            `<span class="tip" role="status"></span>` +
            `</span>`;
          return `${prefix}<section id="${id}" tabindex="-1"><h${meta.level}>${children}${anchor}</h${meta.level}>`;
        }
        return `<h${meta.level} id="${id}">${children}</h${meta.level}>`;
      },
      paragraph(children) {
        if (/^<figure>[\s\S]*<\/figure>$/.test(children)) return children;
        return `<p>${children}</p>`;
      },
      blockquote(children) {
        return `<blockquote>${children}</blockquote>`;
      },
      code(children, meta) {
        const raw = unescapeHtml(children).replace(/\n$/, '');
        const lang = (meta?.language ?? '').trim().toLowerCase();
        const codeId = `code-${++codeIndex}`;
        const copyLabel = lang ? `Copy ${lang} code` : 'Copy code block';
        const regionLabel = lang ? `${lang} code example` : 'Code example';
        const langClass = lang ? ` class="language-${Bun.escapeHTML(lang)}"` : '';
        return (
          `<div class="code-block copyable">` +
          `<div class="code-bar"><span class="code-lang">${Bun.escapeHTML(lang || 'code')}</span>` +
          `<span class="copy">` +
          `<button type="button" class="copy-button" command="--copy" commandfor="${codeId}" aria-label="${Bun.escapeHTML(copyLabel)}">${COPY_ICON_SVG}</button>` +
          `<span class="tip" role="status"></span>` +
          `</span></div>` +
          `<pre role="region" aria-label="${Bun.escapeHTML(regionLabel)}" tabindex="0"><code id="${codeId}"${langClass}>${highlightCode(raw, lang)}</code></pre>` +
          `</div>`
        );
      },
      codespan(children) {
        return `<code>${children}</code>`;
      },
      list(children, meta) {
        const tag = meta.ordered ? 'ol' : 'ul';
        const start = meta.ordered && meta.start > 1 ? ` start="${meta.start}"` : '';
        const cls = children.includes('class="task-item"') ? ' class="task-list"' : '';
        return `<${tag}${start}${cls}>${children}</${tag}>`;
      },
      listItem(children, meta) {
        if (typeof meta.checked === 'boolean') {
          const checked = meta.checked ? ' checked' : '';
          const label = meta.checked ? 'Completed task' : 'Incomplete task';
          return `<li class="task-item"><input type="checkbox" disabled${checked} aria-label="${label}"> <span>${children}</span></li>`;
        }
        return `<li>${children}</li>`;
      },
      hr() {
        return '<hr>';
      },
      table(children) {
        colHeaders = [];
        return `<div class="table-wrapper" tabindex="0" role="region" aria-label="Data table"><table>${children}</table></div>`;
      },
      thead(children) {
        colIndex = 0;
        return `<thead>${children}</thead>`;
      },
      tbody(children) {
        return `<tbody>${children}</tbody>`;
      },
      tr(children) {
        colIndex = 0;
        return `<tr>${children}</tr>`;
      },
      th(children, meta) {
        colHeaders.push(stripTags(children));
        const cls = meta?.align ? ` class="align-${meta.align}"` : '';
        return `<th scope="col"${cls}>${children}</th>`;
      },
      td(children, meta) {
        const label = colHeaders[colIndex++] ?? '';
        const cls = meta?.align ? ` class="align-${meta.align}"` : '';
        return `<td${cls} data-label="${Bun.escapeHTML(label)}">${children}</td>`;
      },
      strong(children) {
        return `<strong>${children}</strong>`;
      },
      emphasis(children) {
        return `<em>${children}</em>`;
      },
      strikethrough(children) {
        return `<del>${children}</del>`;
      },
      link(children, meta) {
        const safe = sanitizeUrl(meta.href);
        if (!safe) return children;
        const rel = /^https?:\/\//i.test(safe) ? ' rel="noopener noreferrer"' : '';
        const title = meta.title ? ` title="${Bun.escapeHTML(meta.title)}"` : '';
        return `<a href="${Bun.escapeHTML(safe)}"${title}${rel}>${children}</a>`;
      },
      image(children, meta) {
        const safe = sanitizeUrl(meta.src);
        if (!safe) return children;
        const size = imageSizes.get(safe);
        const dims = size ? ` width="${size.width}" height="${size.height}"` : '';
        const img = `<img src="${Bun.escapeHTML(safe)}" alt="${Bun.escapeHTML(stripTags(children))}"${dims} loading="lazy" decoding="async">`;
        return meta.title ? `<figure>${img}<figcaption>${Bun.escapeHTML(meta.title)}</figcaption></figure>` : img;
      },
      text(children) {
        return Bun.escapeHTML(children);
      },
      html(children) {
        return Bun.escapeHTML(children);
      },
      linebreak() {
        return '<br>';
      },
    },
    {
      tables: true,
      strikethrough: true,
      tasklists: true,
      autolinks: true,
      headings: { ids: true },
      noHtmlBlocks: true,
      noHtmlSpans: true,
    },
  );

  return {
    html: rawHtml + closeH2(),
    headings,
  };
}
