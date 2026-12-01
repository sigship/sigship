import { NextResponse, type NextRequest } from 'next/server';
import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';
const limit = new Ratelimit({ redis: Redis.fromEnv(), limiter: Ratelimit.slidingWindow(20, '1 h') });
export async function proxy(request: NextRequest) {
  const { success } = await limit.limit(request.headers.get('x-forwarded-for') ?? 'anon');
  return success ? NextResponse.next() : new NextResponse('Too many requests', { status: 429 });
}
