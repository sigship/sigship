export default async function (app) {
  app.post('/items', { schema: { body: { type: 'object', required: ['name'], properties: { name: { type: 'string', maxLength: 80 } } } } }, async (req) => {
    const { name } = req.body;
    return app.db.insert(items).values({ name });
  });
}
