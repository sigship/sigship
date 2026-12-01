import { spawn } from 'node:child_process';
export const unpack = (req, res) => {
  spawn(`tar -xf uploads/${req.body.archive}`, { shell: true }).on('close', () => res.end());
};
