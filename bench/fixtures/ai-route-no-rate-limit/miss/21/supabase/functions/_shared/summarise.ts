import OpenAI from 'npm:openai@4';

const openai = new OpenAI({ apiKey: Deno.env.get('OPENAI_API_KEY') });

// Kept for a feature that is not built yet; no function imports it.
export async function summarise(text: string) {
  const r = await openai.chat.completions.create({ model: 'gpt-4o-mini', messages: [{ role: 'user', content: `Summarise: ${text}` }] });
  return r.choices[0].message.content;
}
