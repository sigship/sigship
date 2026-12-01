import { execSync } from 'node:child_process';
export const version = execSync('git rev-parse --short HEAD').toString().trim();
