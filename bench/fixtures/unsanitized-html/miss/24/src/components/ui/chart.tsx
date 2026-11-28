import * as React from 'react';

type ChartConfig = Record<string, { color?: string }>;

export function ChartStyle({ id, config }: { id: string; config: ChartConfig }) {
  const rules = Object.entries(config)
    .filter(([, c]) => c.color)
    .map(([key, c]) => `  --color-${key}: ${c.color};`)
    .join('\n');
  const css = rules ? `[data-chart=${id}] {\n${rules}\n}` : '';
  return <style dangerouslySetInnerHTML={{ __html: css }} />;
}
