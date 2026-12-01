'use server';
import { headers } from 'next/headers';
import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';
import { generateText } from 'ai';
import { openai } from '@ai-sdk/openai';
const limit = new Ratelimit({ redis: Redis.fromEnv(), limiter: Ratelimit.slidingWindow(10, '1 m') });
export async function ask(q: string) {
  const ip = (await headers()).get('x-forwarded-for') ?? 'anon';
  if (!(await limit.limit(ip)).success) throw new Error('Slow down');
  return (await generateText({ model: openai('gpt-5-mini'), prompt: q })).text;
}
