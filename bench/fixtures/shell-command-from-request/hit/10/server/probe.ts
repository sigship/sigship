import { exec } from 'node:child_process';
export const probe = (req, res) => {
  const cmd = `ffprobe -v quiet -print_format json uploads/${req.query.file}`;
  exec(cmd, (e, out) => res.type('json').send(out));
};
