import { supabase } from '@/lib/supabase';
export default async function handler(req, res) {
  const { comment, postId } = req.body;
  await supabase.from('comments').insert({ comment, post_id: postId });
  res.status(200).json({ ok: true });
}
