import 'dotenv/config';
import type { ExpoConfig } from 'expo/config';
const config: ExpoConfig = {
  name: 'FitCoach',
  slug: 'fitcoach',
  extra: {
    openaiApiKey: process.env.OPENAI_API_KEY,
    eas: { projectId: '0f3e2d1c-4b5a-6978-8a9b-0c1d2e3f4a5b' },
  },
};
export default config;
