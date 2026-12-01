import { spawn } from 'node:child_process';
export const thumb = (req, res) => {
  const { input } = req.body;
  spawn('convert', [input, '-resize', '200x200', 'out.png']).on('close', () => res.end());
};
