'use client';
import { createClient } from '@supabase/supabase-js';
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY!);
export function UserTable() {
  return <button onClick={() => admin.from('profiles').delete().neq('id', '')}>Reset</button>;
}
