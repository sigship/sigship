import { exec } from 'node:child_process';
import { promisify } from 'node:util';
const run = promisify(exec);
export const importRepo = async (req, res) => {
  const { repo } = req.body;
  await run(`git clone --depth 1 ${repo} /tmp/import`);
  res.json({ ok: true });
};
