import { createClient } from 'npm:@supabase/supabase-js@2';
Deno.serve(async () => {
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  await admin.from('profiles').update({ plan: 'pro' }).eq('id', 'x');
  return new Response('ok');
});
