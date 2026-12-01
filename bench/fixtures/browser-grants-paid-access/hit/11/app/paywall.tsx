import { supabase } from '../lib/supabase';
export default function Paywall({ id }: { id: string }) {
  const done = () => supabase.from('profiles').update({ has_paid: true }).eq('id', id);
  return null;
}
