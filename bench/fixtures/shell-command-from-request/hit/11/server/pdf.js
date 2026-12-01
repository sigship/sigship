const shell = require('shelljs');
module.exports = (req, res) => {
  shell.exec(`libreoffice --headless --convert-to pdf uploads/${req.body.input}`);
  res.end();
};
