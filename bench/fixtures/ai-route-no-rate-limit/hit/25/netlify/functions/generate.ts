export const handler = async (event) => {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${process.env.GEMINI_API_KEY}`, { method: 'POST', body: event.body });
  return { statusCode: 200, body: await r.text() };
};
