Deno.serve(async () => {
  const res = await fetch('https://api.github.com/user/repos');
  if (res.status === 403) return new Response(JSON.stringify({ error: 'GitHub rate limit reached, try again later.' }), { status: 429 });
  return new Response(await res.text());
});
