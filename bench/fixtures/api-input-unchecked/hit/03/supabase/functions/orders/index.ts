import { createClient } from 'npm:@supabase/supabase-js@2';
Deno.serve(async (req) => {
  const body = await req.json();
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization')! } } });
  await supabase.from('orders').insert(body);
  return new Response('ok');
});
