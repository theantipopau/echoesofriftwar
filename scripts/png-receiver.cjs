const http = require('http');
const fs = require('fs');
const path = require('path');

// One-shot receiver for a browser-produced PNG data URL. A page cannot write to
// disk, so the proof's contact sheet is POSTed here and decoded.
//
// The method guard matters: an earlier version of this file wrote whatever it
// received on any request, so a `curl` health check -- a GET with no body --
// decoded to an empty buffer and truncated the artifact to zero bytes. Only a
// POST carrying a data URL is a write.
const target = process.argv[2];
if (!target) {
  console.error('usage: node png-receiver.cjs <output.png>');
  process.exit(2);
}
const port = Number(process.argv[3] ?? 5199);

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    return res.end();
  }
  if (req.method !== 'POST') {
    res.writeHead(405, { 'Content-Type': 'text/plain' });
    return res.end('POST a data URL to write the file; GET does nothing');
  }
  const chunks = [];
  req.on('data', (chunk) => chunks.push(chunk));
  req.on('end', () => {
    const body = Buffer.concat(chunks).toString('utf8');
    const comma = body.indexOf(',');
    if (comma < 0) {
      res.writeHead(400, { 'Content-Type': 'text/plain' });
      return res.end('body was not a data URL');
    }
    const header = body.slice(0, comma);
    if (!header.startsWith('data:image/png;base64')) {
      res.writeHead(400, { 'Content-Type': 'text/plain' });
      return res.end(`expected a png data URL, got ${header.slice(0, 40)}`);
    }
    const png = Buffer.from(body.slice(comma + 1), 'base64');
    if (png.length === 0) {
      res.writeHead(400, { 'Content-Type': 'text/plain' });
      return res.end('decoded to zero bytes; refusing to write');
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, png);
    console.log(`wrote ${png.length} bytes to ${target}`);
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end(String(png.length));
    server.close();
  });
});

server.listen(port, '127.0.0.1', () => console.log(`listening ${port}, writing ${target}`));
