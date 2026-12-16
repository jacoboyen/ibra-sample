import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderMarkdown as md } from '../scripts/lib/markdown.mjs';

const flat = (s) => s.replace(/\n/g, '');

test('headings: the page title is the only h1', () => {
  assert.equal(md('# Basics'), '<h2>Basics</h2>');
  assert.equal(md('## Basics'), '<h2>Basics</h2>');
  assert.equal(md('### Detail'), '<h3>Detail</h3>');
});

test('paragraphs, line breaks, bold, italic, strikethrough, code', () => {
  assert.equal(md('One\ntwo\n\nThree'), '<p>One\ntwo</p>\n<p>Three</p>');
  assert.equal(md('Line one\\\nLine two'), '<p>Line one<br>\nLine two</p>');
  assert.equal(md('**Podium:** the *promoter* will ~~not~~ provide `PA`'), '<p><strong>Podium:</strong> the <em>promoter</em> will <del>not</del> provide <code>PA</code></p>');
  assert.equal(md('a **bold *and italic* text** b'), '<p>a <strong>bold <em>and italic</em> text</strong> b</p>');
  assert.equal(md('snake_case_name and 2 * 3 * 4'), '<p>snake_case_name and 2 * 3 * 4</p>');
});

test('lists: bulleted, numbered, nested, with text after', () => {
  assert.equal(flat(md('- Masters 40\\+\n- Masters 50\\+')), '<ul><li>Masters 40+</li><li>Masters 50+</li></ul>');
  assert.equal(flat(md('3. three\n4. four')), '<ol start="3"><li>three</li><li>four</li></ol>');
  assert.equal(
    flat(md('- **Required categories:**\n  - Men 1/2\n  - Women 1/2\n- Podium\n\nAfter.')),
    '<ul><li><strong>Required categories:</strong><ul><li>Men 1/2</li><li>Women 1/2</li></ul></li><li>Podium</li></ul><p>After.</p>',
  );
  assert.equal(md('In 2026. we raced'), '<p>In 2026. we raced</p>');
});

test('quotes and GitHub alerts', () => {
  assert.equal(flat(md('> Quoted')), '<blockquote><p>Quoted</p></blockquote>');
  assert.equal(flat(md('> [!NOTE]\n> Details coming soon.')), '<div class="alert alert-note"><p class="alert-title">Note</p><p>Details coming soon.</p></div>');
});

test('links: site paths get the base path; unsafe schemes are dropped', () => {
  const link = (h) => '/ibra-sample' + h;
  assert.equal(md('See the [board](/about/).', { link }), '<p>See the <a href="/ibra-sample/about/">board</a>.</p>');
  assert.equal(md('[USAC](https://usacycling.org) <mailto:a@b.org>'), '<p><a href="https://usacycling.org">USAC</a> <a href="mailto:a@b.org">a@b.org</a></p>');
  assert.equal(md('[click](javascript:alert(1))'), '<p>click</p>');
  assert.equal(md('[x](data:text/html,hi)'), '<p>x</p>');
});

test('raw HTML is shown as text, never run', () => {
  assert.equal(md('<script>alert(1)</script>'), '<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>');
  assert.equal(md('**<img src=x onerror=alert(1)>**'), '<p><strong>&lt;img src=x onerror=alert(1)&gt;</strong></p>');
  assert.equal(md('[a"onmouseover="x](https://e.com/"onmouseover="x)'), '<p><a href="https://e.com/&quot;onmouseover=&quot;x">a&quot;onmouseover=&quot;x</a></p>');
});
