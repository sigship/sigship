import { prisma } from '@/lib/prisma';
export async function POST(request: Request) {
  const data = await request.json();
  const post = await prisma.post.create({ data });
  return Response.json(post);
}
