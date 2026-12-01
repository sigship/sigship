'use client';
export function Chat() {
  const key = process.env.OPENAI_API_KEY;
  return <button onClick={() => fetch('https://api.openai.com/v1/models', { headers: { Authorization: `Bearer ${key}` } })}>Go</button>;
}
