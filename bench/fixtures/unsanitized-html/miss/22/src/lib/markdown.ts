// Small markdown renderer: everything is escaped before our own tags are added.
const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function renderMarkdown(md: string): string {
  return escapeHtml(md)
    .split(/\n{2,}/)
    .map((block) => `<p>${block.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')}</p>`)
    .join('');
}
