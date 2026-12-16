// Small Markdown renderer for Pages CMS rich-text fields (which save Markdown).
// Supports what the editor produces: headings, paragraphs, line breaks, bulleted and
// numbered lists (nested), quotes (including GitHub alerts like "> [!NOTE]"), horizontal
// rules, code, bold, italic, strikethrough and links.
//
// Safety: raw HTML is never passed through; it is shown as text. Links are limited to
// http(s), mailto, tel, site paths and #anchors.
import { esc } from './util.mjs';

const LIST_ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const RULE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const FENCE = /^\s{0,3}(```|~~~)/;
const QUOTE = /^\s{0,3}>\s?/;
const ALERTS = { NOTE: 'Note', TIP: 'Tip', IMPORTANT: 'Important', WARNING: 'Warning', CAUTION: 'Caution' };

const indentOf = (line) => line.match(/^\s*/)[0].replace(/\t/g, '    ').length;

// options.link(href) rewrites site paths ("/about/") so they work under the site's base path.
export function renderMarkdown(src, options = {}) {
  const opts = { link: (h) => h, ...options };
  const lines = String(src || '').replace(/\r\n?/g, '\n').split('\n');
  return blocks(lines, opts).trim();
}

function blocks(lines, opts) {
  let out = '';
  let para = [];
  const flush = () => {
    if (!para.length) return;
    out += `<p>${para.map((l, i) => inline(l.replace(/(\\|\s{2,})$/, '').trim(), opts) + (i < para.length - 1 && /(\\|\s{2,})$/.test(l) ? '<br>' : '')).join('\n')}</p>\n`;
    para = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) { flush(); continue; }

    if (FENCE.test(line)) {
      flush();
      const fence = line.trim().slice(0, 3);
      const code = [];
      for (i++; i < lines.length && !lines[i].trim().startsWith(fence); i++) code.push(lines[i]);
      out += `<pre><code>${esc(code.join('\n'))}</code></pre>\n`;
      continue;
    }

    const h = line.match(HEADING);
    if (h) {
      flush();
      // The page title is the only h1, so "#" and "##" both become h2.
      const level = Math.min(6, Math.max(2, h[1].length));
      out += `<h${level}>${inline(h[2], opts)}</h${level}>\n`;
      continue;
    }

    if (RULE.test(line)) { flush(); out += '<hr>\n'; continue; }

    if (QUOTE.test(line)) {
      flush();
      const inner = [];
      for (; i < lines.length && QUOTE.test(lines[i]); i++) inner.push(lines[i].replace(QUOTE, ''));
      i--;
      const alert = inner[0]?.trim().match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]$/i);
      if (alert) {
        const kind = alert[1].toUpperCase();
        out += `<div class="alert alert-${kind.toLowerCase()}"><p class="alert-title">${ALERTS[kind]}</p>\n${blocks(inner.slice(1), opts)}</div>\n`;
      } else {
        out += `<blockquote>\n${blocks(inner, opts)}</blockquote>\n`;
      }
      continue;
    }

    // A numbered line only starts a list mid-paragraph if it's "1." (so "2026. was..." stays text).
    if (LIST_ITEM.test(line) && !(para.length && /^\s*\d/.test(line) && !/^\s*1[.)]\s/.test(line))) {
      flush();
      // Collect the whole list: items, their indented continuation lines, and blank lines
      // between items (a blank line followed by something that isn't part of the list ends it).
      const base = indentOf(line);
      const chunk = [];
      for (; i < lines.length; i++) {
        const l = lines[i];
        if (!l.trim()) {
          const next = lines.slice(i + 1).find((x) => x.trim());
          if (next && (indentOf(next) > base || (LIST_ITEM.test(next) && indentOf(next) === base))) { chunk.push(l); continue; }
          break;
        }
        if (indentOf(l) < base) break;
        if (indentOf(l) === base && !LIST_ITEM.test(l)) break;
        chunk.push(l);
      }
      i--;
      out += list(chunk, base, opts);
      continue;
    }

    para.push(line);
  }
  flush();
  return out;
}

// Renders consecutive list items at indent `base`; deeper lines belong to the item above.
function list(chunk, base, opts) {
  let out = '';
  let open = null; // 'ul' | 'ol'
  let item = null;
  const items = [];
  for (const l of chunk) {
    const m = l.match(LIST_ITEM);
    if (m && indentOf(l) === base) {
      item = { ordered: /\d/.test(m[2]), num: parseInt(m[2], 10), first: m[3], rest: [], contentIndent: indentOf(l) + m[2].length + 1 };
      items.push(item);
    } else if (item) {
      item.rest.push(l);
    }
  }
  for (const it of items) {
    const tag = it.ordered ? 'ol' : 'ul';
    if (open !== tag) {
      if (open) out += `</${open}>\n`;
      out += it.ordered && it.num !== 1 ? `<ol start="${it.num}">\n` : `<${tag}>\n`;
      open = tag;
    }
    const nested = it.rest.map((l) => l.slice(Math.min(indentOf(l), it.contentIndent)));
    const hasBlocks = nested.some((l) => l.trim());
    const loose = hasBlocks && nested.some((l, k) => !l.trim() && nested.slice(k + 1).some((x) => x.trim() && !LIST_ITEM.test(x)));
    // Continuation text directly under the item (not a nested list) joins its first line.
    let k = 0;
    const firstLines = [it.first];
    while (k < nested.length && nested[k].trim() && !LIST_ITEM.test(nested[k]) && !QUOTE.test(nested[k])) firstLines.push(nested[k++].trim());
    const head = inline(firstLines.join(' '), opts);
    const tail = blocks(nested.slice(k), opts).trim();
    out += `<li>${loose ? `<p>${head}</p>` : head}${tail ? `\n${tail}\n` : ''}</li>\n`;
  }
  if (open) out += `</${open}>\n`;
  return out;
}

function safeHref(raw, opts) {
  const href = raw.trim();
  if (/^(https?:|mailto:|tel:)/i.test(href)) return href;
  if (href.startsWith('#')) return href;
  if (href.startsWith('/') && !href.startsWith('//')) return opts.link(href);
  if (!/^[a-z][a-z0-9+.-]*:/i.test(href) && !href.startsWith('//')) return href; // relative path
  return ''; // javascript:, data:, etc.
}

const PUNCT = /[\\`*_{}[\]()#+\-.!<>|~"']/;

function inline(s, opts) {
  let out = '';
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    const rest = s.slice(i);

    if (c === '\\' && i + 1 < s.length && PUNCT.test(s[i + 1])) { out += esc(s[i + 1]); i += 2; continue; }

    if (c === '`') {
      const j = s.indexOf('`', i + 1);
      if (j > i + 1) { out += `<code>${esc(s.slice(i + 1, j))}</code>`; i = j + 1; continue; }
    }

    if (c === '[') {
      const m = rest.match(/^\[((?:\\.|[^\]\\])*)\]\(\s*<?([^\s<>()]+(?:\([^\s()]*\))?)>?(?:\s+"[^"]*")?\s*\)/);
      if (m) {
        const href = safeHref(m[2], opts);
        const text = inline(m[1], opts);
        out += href ? `<a href="${esc(href)}">${text}</a>` : text;
        i += m[0].length;
        continue;
      }
    }

    if (c === '<') {
      const m = rest.match(/^<((?:https?:\/\/|mailto:)[^\s<>]+)>/i);
      if (m) { out += `<a href="${esc(m[1])}">${esc(m[1].replace(/^mailto:/i, ''))}</a>`; i += m[0].length; continue; }
    }

    if ((c === '*' || c === '_' || c === '~') && !(c === '_' && /\w/.test(s[i - 1] || ''))) {
      const dbl = s[i + 1] === c;
      if (c !== '~' || dbl) {
        const mark = dbl ? c + c : c;
        const start = i + mark.length;
        // Closing marker: not right after whitespace, not part of a longer run of the same
        // character (so "*" doesn't close on "**"), and for "_" not inside a word.
        const closes = (j) => j > start && !/\s/.test(s[j - 1]) && (dbl || (s[j + 1] !== c && s[j - 1] !== c)) && !(c === '_' && /\w/.test(s[j + mark.length] || ''));
        let j = s.indexOf(mark, start);
        while (j !== -1 && !closes(j)) j = s.indexOf(mark, j + 1);
        if (j !== -1 && !/\s/.test(s[start] || ' ')) {
          const inner = inline(s.slice(start, j), opts);
          out += c === '~' ? `<del>${inner}</del>` : dbl ? `<strong>${inner}</strong>` : `<em>${inner}</em>`;
          i = j + mark.length;
          continue;
        }
      }
    }

    out += esc(c);
    i++;
  }
  return out;
}
