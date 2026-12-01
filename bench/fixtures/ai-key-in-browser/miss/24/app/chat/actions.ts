'use server';
export async function ask(q: string) {
  const r = await fetch('https://api.groq.com/openai/v1/chat/completions', { method: 'POST', headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}` }, body: JSON.stringify({ messages: [{ role: 'user', content: q }] }) });
  return r.json();
}
