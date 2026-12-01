import { db } from '@/lib/db';
import { users } from '@/lib/schema';
export async function POST(req: Request) {
  const evt = await req.json();
  await db.insert(users).values({ id: evt.data.id, email: evt.data.email_addresses[0].email_address });
  return new Response('ok');
}
