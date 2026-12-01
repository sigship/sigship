export const get = async (req, res) => {
  const { id } = req.params;
  const result = await pool.query('SELECT * FROM users WHERE id = ' + id);
  res.json(result.rows);
};
