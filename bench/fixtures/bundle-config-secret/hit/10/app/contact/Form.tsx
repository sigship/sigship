'use client';
import { useState } from 'react';
export default function Form() {
  const [email, setEmail] = useState('');
  const send = () => fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}` }, body: JSON.stringify({ to: email }) });
  return <button onClick={send}>Send</button>;
}
