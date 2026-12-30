export interface PostFrontmatter {
  title: string;
  date: Temporal.PlainDate;
  updated?: Temporal.PlainDate;
  readTime: string;
  excerpt: string;
  tags: string[];
  draft: boolean;
}

export interface ParsedPostSource {
  frontmatter: PostFrontmatter;
  body: string;
}

interface RawFrontmatter {
  title: string;
  date: string;
  updated?: string;
  readTime?: string;
  excerpt?: string;
  tags?: string[];
  draft?: boolean;
}

export function parsePlainDate(raw: string): Temporal.PlainDate {
  const input = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(input)) return Temporal.PlainDate.from(input);
  return Temporal.Instant.fromEpochMilliseconds(Date.parse(`${input} UTC`))
    .toZonedDateTimeISO('UTC')
    .toPlainDate();
}

export const formatDateShort = (date: Temporal.PlainDate) =>
  date.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

export const formatMonthDay = (date: Temporal.PlainDate) =>
  date.toLocaleString('en-US', { month: 'short', day: '2-digit' });

export const formatDateLong = (date: Temporal.PlainDate) =>
  date.toLocaleString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });

export const formatDateRfc822 = (date: Temporal.PlainDate) =>
  new Date(date.toZonedDateTime('UTC').epochMilliseconds).toUTCString();

function estimateReadTime(markdown: string): string {
  const words = markdown.replace(/```[\s\S]*?```/g, ' ').trim().split(/\s+/).filter(Boolean).length;
  return `${Math.max(1, Math.round(words / 220))} min read`;
}

export function parseFrontmatter(source: string): ParsedPostSource {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n([\s\S]*))?$/.exec(source);
  if (!match) throw new Error('Invalid frontmatter');

  const data = Bun.YAML.parse(match[1]) as RawFrontmatter;
  const body = (match[2] ?? '').trimStart();

  return {
    frontmatter: {
      title: String(data.title),
      date: parsePlainDate(String(data.date)),
      updated: data.updated ? parsePlainDate(String(data.updated)) : undefined,
      readTime: data.readTime ? String(data.readTime) : estimateReadTime(body),
      excerpt: data.excerpt ? String(data.excerpt) : '',
      tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
      draft: Boolean(data.draft),
    },
    body,
  };
}
