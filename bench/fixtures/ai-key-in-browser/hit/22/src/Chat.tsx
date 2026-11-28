import { useState } from 'react';
import OpenAI from 'openai';

const openai = new OpenAI({ apiKey: import.meta.env.VITE_OPENAI_KEY, dangerouslyAllowBrowser: true });

export default function Chat() {
  const [answer, setAnswer] = useState('');
  const send = async () => {
    const question = (document.getElementById('q') as HTMLInputElement).value;
    const r = await openai.chat.completions.create({ model: 'gpt-4o-mini', messages: [{ role: 'user', content: question }] });
    setAnswer(r.choices[0].message.content ?? '');
  };
  return <div><input id="q" /><button onClick={send}>Ask</button><p>{answer}</p></div>;
}
