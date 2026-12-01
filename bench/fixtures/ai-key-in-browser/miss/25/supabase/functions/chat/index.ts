Deno.serve(async (req) => {
  const { messages } = await req.json();
  return fetch('https://ai.gateway.lovable.dev/v1/chat/completions', { method: 'POST', headers: { Authorization: `Bearer ${Deno.env.get('LOVABLE_API_KEY')}` }, body: JSON.stringify({ messages }) });
});
