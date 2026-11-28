import { useState } from 'react';
import OpenAI from 'openai';

// Bring your own key: the visitor pastes their key here and it is sent only to OpenAI.
export default function AskBox() {
  const [apiKey, setApiKey] = useState('');
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const ask = async () => {
    const openai = new OpenAI({ apiKey, dangerouslyAllowBrowser: true });
    const r = await openai.chat.completions.create({ model: 'gpt-4o-mini', messages: [{ role: 'user', content: question }] });
    setAnswer(r.choices[0].message.content ?? '');
  };
  return (
    <div>
      <input type="password" placeholder="Your OpenAI API key" value={apiKey} onChange={(e) => setApiKey(e.target.value)} />
      <input value={question} onChange={(e) => setQuestion(e.target.value)} />
      <button onClick={ask}>Ask</button>
      <p>{answer}</p>
    </div>
  );
}
