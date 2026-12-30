interface LangDef {
  keywords: Set<string>;
  constants: Set<string>;
  lineComment?: string;
  blockComment?: [string, string];
  hashComment?: boolean;
  backtickString?: boolean;
  tripleQuote?: boolean;
  caseInsensitive?: boolean;
  mode?: 'css' | 'html' | 'diff' | 'json';
}

const JS_KW = new Set([
  'as', 'async', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue',
  'debugger', 'default', 'delete', 'do', 'else', 'enum', 'export', 'extends',
  'finally', 'for', 'from', 'function', 'get', 'if', 'implements', 'import', 'in',
  'instanceof', 'interface', 'keyof', 'let', 'new', 'of', 'private', 'protected',
  'public', 'readonly', 'return', 'satisfies', 'set', 'static', 'super', 'switch',
  'this', 'throw', 'try', 'type', 'typeof', 'var', 'void', 'while', 'with', 'yield',
]);

const JS_CONST = new Set(['true', 'false', 'null', 'undefined', 'NaN', 'Infinity']);

const GO_KW = new Set([
  'break', 'case', 'chan', 'const', 'continue', 'default', 'defer', 'else',
  'fallthrough', 'for', 'func', 'go', 'goto', 'if', 'import', 'interface', 'map',
  'package', 'range', 'return', 'select', 'struct', 'switch', 'type', 'var',
]);

const PY_KW = new Set([
  'and', 'as', 'assert', 'async', 'await', 'break', 'class', 'continue', 'def',
  'del', 'elif', 'else', 'except', 'finally', 'for', 'from', 'global', 'if',
  'import', 'in', 'is', 'lambda', 'match', 'nonlocal', 'not', 'or', 'pass',
  'raise', 'return', 'try', 'while', 'with', 'yield',
]);

const BASH_KW = new Set([
  'case', 'do', 'done', 'elif', 'else', 'esac', 'export', 'fi', 'for', 'function',
  'if', 'in', 'local', 'readonly', 'return', 'select', 'then', 'until', 'while',
]);

const RUST_KW = new Set([
  'as', 'async', 'await', 'break', 'const', 'continue', 'crate', 'dyn', 'else',
  'enum', 'extern', 'fn', 'for', 'if', 'impl', 'in', 'let', 'loop', 'match',
  'mod', 'move', 'mut', 'pub', 'ref', 'return', 'self', 'Self', 'static',
  'struct', 'super', 'trait', 'type', 'unsafe', 'use', 'where', 'while',
]);

const C_KW = new Set([
  'auto', 'break', 'case', 'char', 'class', 'const', 'continue', 'default', 'do',
  'double', 'else', 'enum', 'extern', 'float', 'for', 'goto', 'if', 'inline',
  'int', 'long', 'namespace', 'new', 'nullptr', 'operator', 'private', 'protected',
  'public', 'return', 'short', 'signed', 'sizeof', 'static', 'struct', 'switch',
  'template', 'this', 'typedef', 'typename', 'union', 'unsigned', 'using',
  'virtual', 'void', 'volatile', 'while',
]);

const SQL_KW = new Set([
  'select', 'from', 'where', 'insert', 'into', 'values', 'update', 'set', 'delete',
  'create', 'table', 'index', 'drop', 'alter', 'join', 'left', 'right', 'inner',
  'outer', 'on', 'group', 'by', 'order', 'asc', 'desc', 'limit', 'offset', 'as',
  'and', 'or', 'not', 'in', 'is', 'like', 'having', 'distinct', 'union', 'with',
  'primary', 'key', 'references', 'default', 'unique', 'returning',
]);

const LANGS: Record<string, LangDef> = {
  js: { keywords: JS_KW, constants: JS_CONST, lineComment: '//', blockComment: ['/*', '*/'], backtickString: true },
  ts: { keywords: JS_KW, constants: JS_CONST, lineComment: '//', blockComment: ['/*', '*/'], backtickString: true },
  go: { keywords: GO_KW, constants: new Set(['true', 'false', 'nil', 'iota']), lineComment: '//', blockComment: ['/*', '*/'], backtickString: true },
  py: { keywords: PY_KW, constants: new Set(['True', 'False', 'None']), hashComment: true, tripleQuote: true },
  sh: { keywords: BASH_KW, constants: new Set(['true', 'false']), hashComment: true, backtickString: true },
  rs: { keywords: RUST_KW, constants: new Set(['true', 'false', 'None', 'Some', 'Ok', 'Err']), lineComment: '//', blockComment: ['/*', '*/'] },
  c: { keywords: C_KW, constants: new Set(['true', 'false', 'NULL', 'nullptr']), lineComment: '//', blockComment: ['/*', '*/'] },
  qml: { keywords: new Set([...JS_KW, 'property', 'signal', 'required', 'pragma', 'alias', 'on']), constants: JS_CONST, lineComment: '//', blockComment: ['/*', '*/'], backtickString: true },
  sql: { keywords: SQL_KW, constants: new Set(['true', 'false', 'null']), lineComment: '--', blockComment: ['/*', '*/'], caseInsensitive: true },
  json: { keywords: new Set(), constants: new Set(['true', 'false', 'null']), mode: 'json' },
  css: { keywords: new Set(), constants: new Set(), blockComment: ['/*', '*/'], mode: 'css' },
  html: { keywords: new Set(), constants: new Set(), mode: 'html' },
  diff: { keywords: new Set(), constants: new Set(), mode: 'diff' },
};

const ALIASES: Record<string, string> = {
  javascript: 'js', jsx: 'js', mjs: 'js', cjs: 'js',
  typescript: 'ts', tsx: 'ts', mts: 'ts',
  golang: 'go', python: 'py',
  bash: 'sh', shell: 'sh', zsh: 'sh', console: 'sh',
  rust: 'rs', cpp: 'c', 'c++': 'c', h: 'c', hpp: 'c',
  jsonc: 'json', xml: 'html', svg: 'html', patch: 'diff',
};

const wrap = (cls: string, text: string) => `<span class="tok-${cls}">${Bun.escapeHTML(text)}</span>`;
const isIdentStart = (ch: number) => (ch >= 65 && ch <= 90) || (ch >= 97 && ch <= 122) || ch === 95 || ch === 36;
const isIdentPart = (ch: number) => isIdentStart(ch) || (ch >= 48 && ch <= 57);
const isDigit = (ch: number) => ch >= 48 && ch <= 57;

function highlightDiff(code: string): string {
  return code
    .split('\n')
    .map((line) => {
      if (line.startsWith('+++') || line.startsWith('---') || line.startsWith('@@')) return wrap('f', line);
      if (line.startsWith('+')) return wrap('s', line);
      if (line.startsWith('-')) return wrap('e', line);
      return Bun.escapeHTML(line);
    })
    .join('\n');
}

function highlightHtml(code: string): string {
  let out = '';
  for (let i = 0; i < code.length; ) {
    if (code.startsWith('<!--', i)) {
      const end = code.indexOf('-->', i + 4);
      const stop = end === -1 ? code.length : end + 3;
      out += wrap('c', code.slice(i, stop));
      i = stop;
      continue;
    }
    if (code.charCodeAt(i) === 60) {
      let j = i + 1;
      if (j < code.length && (code.charCodeAt(j) === 47 || code.charCodeAt(j) === 33)) j++;
      const tagStart = j;
      while (j < code.length && /[A-Za-z0-9:_-]/.test(code[j])) j++;
      if (j > tagStart) {
        out += Bun.escapeHTML(code.slice(i, tagStart)) + wrap('f', code.slice(tagStart, j));
        i = j;
        while (i < code.length && code.charCodeAt(i) !== 62) {
          const ch = code.charCodeAt(i);
          if (ch === 34 || ch === 39) {
            let s = i + 1;
            while (s < code.length && code.charCodeAt(s) !== ch) s++;
            if (s < code.length) s++;
            out += wrap('s', code.slice(i, s));
            i = s;
          } else if (/[A-Za-z_:@-]/.test(code[i])) {
            let a = i + 1;
            while (a < code.length && /[A-Za-z0-9_:@.-]/.test(code[a])) a++;
            out += wrap('k', code.slice(i, a));
            i = a;
          } else {
            out += Bun.escapeHTML(code[i++]);
          }
        }
        if (i < code.length) out += Bun.escapeHTML(code[i++]);
        continue;
      }
    }
    const next = code.indexOf('<', i + 1);
    const stop = next === -1 ? code.length : next;
    out += Bun.escapeHTML(code.slice(i, stop));
    i = stop;
  }
  return out;
}

function highlightCss(code: string): string {
  let out = '';
  let depth = 0;
  for (let i = 0; i < code.length; ) {
    if (code.startsWith('/*', i)) {
      const end = code.indexOf('*/', i + 2);
      const stop = end === -1 ? code.length : end + 2;
      out += wrap('c', code.slice(i, stop));
      i = stop;
      continue;
    }
    const ch = code.charCodeAt(i);
    if (ch === 34 || ch === 39) {
      let j = i + 1;
      while (j < code.length) {
        if (code.charCodeAt(j) === 92) { j += 2; continue; }
        if (code.charCodeAt(j) === ch) { j++; break; }
        j++;
      }
      out += wrap('s', code.slice(i, j));
      i = j;
      continue;
    }
    if (ch === 123) { depth++; out += '{'; i++; continue; }
    if (ch === 125) { depth = Math.max(0, depth - 1); out += '}'; i++; continue; }
    if (ch === 64 || ch === 35) {
      let j = i + 1;
      while (j < code.length && /[A-Za-z0-9_-]/.test(code[j])) j++;
      out += wrap(ch === 64 ? 'k' : 'f', code.slice(i, j));
      i = j;
      continue;
    }
    if (isDigit(ch) || (ch === 46 && i + 1 < code.length && isDigit(code.charCodeAt(i + 1)))) {
      let j = i + 1;
      while (j < code.length && /[0-9.a-zA-Z%]/.test(code[j])) j++;
      out += wrap('f', code.slice(i, j));
      i = j;
      continue;
    }
    if (/[A-Za-z_.-]/.test(code[i])) {
      let j = i + 1;
      while (j < code.length && /[A-Za-z0-9_-]/.test(code[j])) j++;
      const word = code.slice(i, j);
      let k = j;
      while (k < code.length && (code.charCodeAt(k) === 32 || code.charCodeAt(k) === 9)) k++;
      if (code.charCodeAt(j) === 40 || (depth === 0 && word.startsWith('.'))) out += wrap('f', word);
      else if (depth > 0 && code.charCodeAt(k) === 58 && code.charCodeAt(k + 1) !== 58) out += wrap('k', word);
      else out += Bun.escapeHTML(word);
      i = j;
      continue;
    }
    out += Bun.escapeHTML(code[i++]);
  }
  return out;
}

export function highlightCode(code: string, lang?: string): string {
  const key = lang?.toLowerCase().trim() ?? '';
  const def = LANGS[key] ?? LANGS[ALIASES[key]];
  if (!def) return Bun.escapeHTML(code);
  if (def.mode === 'diff') return highlightDiff(code);
  if (def.mode === 'html') return highlightHtml(code);
  if (def.mode === 'css') return highlightCss(code);

  let out = '';
  for (let i = 0; i < code.length; ) {
    const ch = code.charCodeAt(i);

    if (def.blockComment && code.startsWith(def.blockComment[0], i)) {
      const end = code.indexOf(def.blockComment[1], i + def.blockComment[0].length);
      const stop = end === -1 ? code.length : end + def.blockComment[1].length;
      out += wrap('c', code.slice(i, stop));
      i = stop;
      continue;
    }

    if ((def.lineComment && code.startsWith(def.lineComment, i)) || (def.hashComment && ch === 35)) {
      const end = code.indexOf('\n', i);
      const stop = end === -1 ? code.length : end;
      out += wrap('c', code.slice(i, stop));
      i = stop;
      continue;
    }

    if (def.tripleQuote && (code.startsWith('"""', i) || code.startsWith("'''", i))) {
      const delim = code.slice(i, i + 3);
      let j = i + 3;
      while (j < code.length) {
        if (code.charCodeAt(j) === 92) { j += 2; continue; }
        if (code.startsWith(delim, j)) { j += 3; break; }
        j++;
      }
      out += wrap('s', code.slice(i, j));
      i = j;
      continue;
    }

    if (ch === 34 || ch === 39 || (def.backtickString && ch === 96)) {
      let j = i + 1;
      while (j < code.length) {
        const c = code.charCodeAt(j);
        if (c === 92) { j += 2; continue; }
        if (c === ch) { j++; break; }
        if (c === 10 && ch !== 96) break;
        j++;
      }
      const token = code.slice(i, j);
      if (def.mode === 'json' && ch === 34) {
        let k = j;
        while (k < code.length && (code.charCodeAt(k) === 32 || code.charCodeAt(k) === 9)) k++;
        out += wrap(code.charCodeAt(k) === 58 ? 'f' : 's', token);
      } else {
        out += wrap('s', token);
      }
      i = j;
      continue;
    }

    if (isDigit(ch)) {
      let j = i + 1;
      while (j < code.length && /[0-9a-fA-FxXoObB._n]/.test(code[j])) j++;
      out += wrap('f', code.slice(i, j));
      i = j;
      continue;
    }

    if (isIdentStart(ch)) {
      let j = i + 1;
      while (j < code.length && isIdentPart(code.charCodeAt(j))) j++;
      const word = code.slice(i, j);
      const check = def.caseInsensitive ? word.toLowerCase() : word;

      if (def.keywords.has(check)) out += wrap('k', word);
      else if (def.constants.has(check)) out += wrap('f', word);
      else {
        let k = j;
        while (k < code.length && code.charCodeAt(k) === 32) k++;
        if (code.charCodeAt(k) === 40 || (!def.caseInsensitive && ch >= 65 && ch <= 90 && word.length > 1 && /[a-z]/.test(word))) {
          out += wrap('f', word);
        } else {
          out += Bun.escapeHTML(word);
        }
      }
      i = j;
      continue;
    }

    out += Bun.escapeHTML(code[i++]);
  }
  return out;
}
