import Bottleneck from 'bottleneck';
import OpenAI from 'openai';
const openai = new OpenAI();
const queue = new Bottleneck({ maxConcurrent: 2, minTime: 500, reservoir: 1000 });
export const ask = (req, res) => queue.schedule(() => openai.chat.completions.create({ model: 'gpt-5-mini', messages: req.body.messages })).then((r) => res.json(r));
