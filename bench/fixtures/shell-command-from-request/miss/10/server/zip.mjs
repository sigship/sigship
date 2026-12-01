import { $ } from 'zx';
export const zip = async (req, res) => {
  await $`zip -r /tmp/out.zip ${req.body.folder}`;
  res.end();
};
