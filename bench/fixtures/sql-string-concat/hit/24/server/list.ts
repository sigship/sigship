export const list = (req, res) => {
  const { sort, dir } = req.query;
  return db('posts').orderByRaw(`${sort} ${dir}`).then((rows) => res.json(rows));
};
