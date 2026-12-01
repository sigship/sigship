import { useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
export default function PaymentSuccess() {
  useEffect(() => {
    supabase.auth.getUser().then(({ data: { user } }) => supabase.from('profiles').update({ is_premium: true }).eq('id', user!.id));
  }, []);
  return <p>Welcome to Premium!</p>;
}
