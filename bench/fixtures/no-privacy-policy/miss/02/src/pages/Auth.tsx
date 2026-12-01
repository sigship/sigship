import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
export default function Auth() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const signUp = () => supabase.auth.signUp({ email, password });
  return <form><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /><button onClick={signUp}>Sign up</button><a href="/legal">Privacy policy</a></form>;
}
