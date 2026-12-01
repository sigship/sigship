const { exec } = require('child_process');
module.exports = (app) => app.get('/api/ping', (req, res) => exec('ping -c 1 ' + req.query.host, (e, out) => res.send(out)));
