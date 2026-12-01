import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
const Feedback = z.object({ message: z.string().min(1).max(2000), rating: z.number().int().min(1).max(5) });
export async function POST(req: Request) {
  const parsed = Feedback.safeParse(await req.json());
  if (!parsed.success) return new Response('Bad request', { status: 400 });
  await (await createClient()).from('feedback').insert(parsed.data);
  return Response.json({ ok: true });
}
