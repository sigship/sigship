import { supabase } from '@/lib/supabase';
export default function Pricing({ userId }: { userId: string }) {
  const upgrade = () => supabase.from('subscriptions').update({ plan: 'pro', status: 'active' }).eq('user_id', userId);
  return <button onClick={upgrade}>Upgrade</button>;
}
