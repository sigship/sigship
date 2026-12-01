import { db } from '@/lib/firebaseAdmin';
export async function POST(req: Request) {
  const payload = await req.json();
  await db.collection('leads').add(payload);
  return Response.json({ ok: true });
}
