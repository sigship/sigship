import { execFile } from 'node:child_process';
export const convert = (req, res) => {
  const { fileId } = req.body;
  execFile('ffmpeg', ['-i', `uploads/${fileId}`, `converted/${fileId}.mp4`], () => res.end());
};
