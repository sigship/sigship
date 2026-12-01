import { z } from 'zod';
const Note = z.object({ title: z.string().max(200), body: z.string().max(20000) });
export const validateNote = (input: unknown) => Note.parse(input);
