// Probe server. Prints every request that reaches it, so we can see which
// host the app (or the browser it opens) really connected to.
// HOST=0.0.0.0 makes it reachable from a phone on the same network.
import http from 'node:http';
import crypto from 'node:crypto';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);
let linkingCase = 'none';

const server = http.createServer((req, res) => {
  const url = req.url;
  if (url.startsWith('/__set-linking/')) {
    linkingCase = url.split('/')[2];
    return res.end('ok');
  }
  if (url === '/__linking') {
    const current = linkingCase;
    linkingCase = 'none';
    return res.end(current);
  }
  if (url === '/__report') {
    let body = '';
    req.on('data', chunk => (body += chunk));
    req.on('end', () => {
      console.log('APP REPORT\n' + body);
      res.end('ok');
    });
    return;
  }
  if (url === '/favicon.ico' || url.startsWith('/apple-touch-icon')) {
    res.statusCode = 404;
    return res.end();
  }
  const browser = /Safari|Chrome/.test(req.headers['user-agent'] ?? '');
  console.log(`SERVER GOT http ${url}${browser ? '  (from the browser)' : ''}`);
  if (url.includes('img')) {
    res.setHeader('Content-Type', 'image/png');
    return res.end(PNG);
  }
  res.setHeader('Content-Type', 'text/html');
  res.end(`<h1>probe server reached</h1><p>${url.replace(/[<&]/g, '')}</p>`);
});

server.on('upgrade', (req, socket) => {
  console.log(`SERVER GOT websocket ${req.url}`);
  const accept = crypto
    .createHash('sha1')
    .update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
    .digest('base64');
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
  );
  socket.on('error', () => {});
  setTimeout(() => socket.destroy(), 3000);
});

const host = process.env.HOST ?? '127.0.0.1';
server.listen(8099, host, () => console.log(`probe server on ${host}:8099`));
