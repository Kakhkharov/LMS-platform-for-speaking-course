import { createRequire } from 'module';
const require = createRequire(import.meta.url);

const app = require('../server/server.js');

export default function handler(req, res) {
  if (req.url && !req.url.startsWith('/api') && !req.url.startsWith('/uploads')) {
    req.url = '/api' + (req.url.startsWith('/') ? req.url : '/' + req.url);
  }
  return app(req, res);
}
