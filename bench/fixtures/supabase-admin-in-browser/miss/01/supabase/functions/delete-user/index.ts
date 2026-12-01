import { createClient } from 'npm:@supabase/supabase-js@2';
Deno.serve(async (req) => {
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { id } = await req.json();
  await admin.auth.admin.deleteUser(id);
  return new Response('ok');
});
