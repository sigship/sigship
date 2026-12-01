'use client';
export function Summarize({ text }: { text: string }) {
  const run = () => fetch('https://api.groq.com/openai/v1/chat/completions', { method: 'POST', headers: { Authorization: `Bearer ${process.env.NEXT_PUBLIC_GROQ_KEY}` }, body: JSON.stringify({ messages: [{ role: 'user', content: text }] }) });
  return <button onClick={run}>Summarize</button>;
}
