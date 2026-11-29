const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  const session = req.headers.get('cookie')?.match(/sb-session=([^;]+)/)?.[1];
  const token = req.headers.get('authorization')?.replace('Bearer ', '') ?? session;
  return new Response(JSON.stringify({ token: Boolean(token) }), { headers: { ...corsHeaders, 'content-type': 'application/json' } });
});
