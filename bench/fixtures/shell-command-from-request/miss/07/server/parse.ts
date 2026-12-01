export const parse = (req, res) => {
  const m = /(\d+)/.exec(req.body.value);
  res.json({ n: m?.[1] });
};
