const http = require('node:http');
http.createServer((req, res) => {
  if (req.method !== 'POST' || req.url !== '/alertas') return res.writeHead(404).end();
  let body = '';
  req.on('data', chunk => {
    body += chunk;
    if (body.length > 262144) req.destroy();
  });
  req.on('end', () => {
    try {
      const event = JSON.parse(body);
      console.log(JSON.stringify({ time: new Date().toISOString(), status: event.status, title: event.title }));
      res.writeHead(204).end();
    } catch {
      res.writeHead(400).end();
    }
  });
}).listen(8080);
