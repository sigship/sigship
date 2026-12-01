export const chat = async (req, res) => {
  const r = await fetch('https://openrouter.ai/api/v1/chat/completions', { method: 'POST', headers: { Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}` }, body: JSON.stringify({ messages: req.body.messages }) });
  res.json(await r.json());
};
