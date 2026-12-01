'use server';
import { generateText } from 'ai';
import { openai } from '@ai-sdk/openai';
export async function ask(question: string) {
  const { text } = await generateText({ model: openai('gpt-5-mini'), prompt: question });
  return text;
}
