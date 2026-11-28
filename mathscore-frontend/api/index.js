import { createRequire } from 'module';
const require = createRequire(import.meta.url);

const app = require('../server/server.js');

export default function handler(req, res) {
  const matchedPath = req.headers['x-matched-path'] || req.headers['x-forwarded-uri'];
  if (matchedPath && matchedPath.startsWith('/api') && (req.url === '/api' || req.url === '/api/' || req.url === '/')) {
    req.url = matchedPath;
  }
  if (req.url && !req.url.startsWith('/api') && !req.url.startsWith('/uploads')) {
    req.url = '/api' + (req.url.startsWith('/') ? req.url : '/' + req.url);
  }
  return app(req, res);
}
