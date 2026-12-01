import { exec } from 'node:child_process';
import { randomUUID } from 'node:crypto';
export const start = (req, res) => {
  const jobId = randomUUID();
  exec(`node worker.js ${jobId}`);
  res.json({ jobId, name: req.body.name });
};
