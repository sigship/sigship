import { streamText } from 'ai';
import { openai } from '@ai-sdk/openai';
export async function POST(req: Request) {
  const { messages } = await req.json();
  return streamText({ model: openai('gpt-5-mini'), messages }).toUIMessageStreamResponse();
}
