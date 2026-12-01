'use server';
import { createAdminClient } from '@/lib/supabase/admin';
export async function activate(id: string) {
  await createAdminClient().from('profiles').update({ plan: 'pro' }).eq('id', id);
}
