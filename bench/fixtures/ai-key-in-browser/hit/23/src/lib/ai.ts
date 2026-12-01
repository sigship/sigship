const KEY = import.meta.env.VITE_OPENROUTER_API_KEY;
export const ask = (messages) => fetch('https://openrouter.ai/api/v1/chat/completions', { method: 'POST', headers: { Authorization: `Bearer ${KEY}` }, body: JSON.stringify({ model: 'anthropic/claude-sonnet-4.5', messages }) });
