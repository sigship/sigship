import { createClient } from '@supabase/supabase-js';
const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_ANON_KEY!);
export const handler = async (event) => {
  const { email } = JSON.parse(event.body);
  await supabase.from('subscribers').insert({ email });
  return { statusCode: 200 };
};
