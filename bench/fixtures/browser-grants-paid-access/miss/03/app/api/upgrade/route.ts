import { createAdminClient } from '@/lib/supabase/admin';
export async function POST() {
  await createAdminClient().from('profiles').update({ is_premium: true }).eq('id', 'x');
  return Response.json({ ok: true });
}
