import { defineConfig } from 'vite';
export default defineConfig({ define: { 'import.meta.env.ANTHROPIC_KEY': JSON.stringify(process.env.ANTHROPIC_API_KEY) } });
