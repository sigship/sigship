import { supabase } from '@/lib/supabase';
export default function Team({ id }: { id: string }) {
  const promote = () => supabase.from('profiles').upsert({ id, role: 'admin' });
  return <button onClick={promote}>Make admin</button>;
}
