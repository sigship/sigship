import { reply } from '../_shared/ai.ts';

Deno.serve(async (req) => {
  const { messages } = await req.json();
  return reply(messages).toTextStreamResponse();
});
