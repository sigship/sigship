import { streamText } from 'npm:ai@5';
import { createOpenAI } from 'npm:@ai-sdk/openai@2';

const gateway = createOpenAI({ apiKey: Deno.env.get('AI_GATEWAY_KEY'), baseURL: 'https://gateway.example.com/v1' });

export function reply(messages) {
  return streamText({ model: gateway('gpt-4o-mini'), messages });
}

export function friendlyError(status: number) {
  if (status === 429) return 'The AI is busy right now. Please try again in a moment.';
  return 'Something went wrong.';
}
