import { createClient } from '@supabase/supabase-js';
export default async function handler(req, res) {
  const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  res.json(await admin.auth.admin.listUsers());
}
