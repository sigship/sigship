import DOMPurify from 'dompurify-lite';
import { escapeHtml } from './escape.js';
export function show(list, c) {
  list.innerHTML = `
    <article>
      <h3>${escapeHtml(c.author)}</h3>
      <div>${DOMPurify.sanitize(c.html)}</div>
    </article>`;
}
