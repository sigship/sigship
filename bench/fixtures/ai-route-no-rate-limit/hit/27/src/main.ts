import Fastify from 'fastify';
import OpenAI from 'openai';
const app = Fastify({ logger: true });
const openai = new OpenAI();
app.post('/summarize', async (req) => openai.responses.create({ model: 'gpt-5-mini', input: String(req.body) }));
app.listen({ port: 3000 });
