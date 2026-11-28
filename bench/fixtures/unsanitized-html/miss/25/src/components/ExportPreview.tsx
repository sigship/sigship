type Node = { x: number; y: number; label: string };

function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function buildDiagram(nodes: Node[]): string {
  const items = nodes.map((n) => `<text x="${n.x}" y="${n.y}">${escapeXml(n.label)}</text>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg">${items}</svg>`;
}

export function ExportPreview({ nodes }: { nodes: Node[] }) {
  return <div className="preview" dangerouslySetInnerHTML={{ __html: buildDiagram(nodes) }} />;
}
