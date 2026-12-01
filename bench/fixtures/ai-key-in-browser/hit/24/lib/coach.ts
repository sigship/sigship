import Constants from 'expo-constants';
const apiKey = Constants.expoConfig?.extra?.openaiApiKey as string;
export const workout = (goal: string) => fetch('https://api.openai.com/v1/chat/completions', { method: 'POST', headers: { Authorization: `Bearer ${apiKey}` }, body: JSON.stringify({ model: 'gpt-5-mini', messages: [{ role: 'user', content: goal }] }) });
