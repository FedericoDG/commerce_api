import { createServer } from 'node:http';

// Bootstrap server used by the Docker Compose API service; replaced by the full
// Express application in T-008.
const port = Number(process.env.PORT ?? 3000);

const server = createServer((request, response) => {
  if (request.url === '/health') {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ success: true, data: { status: 'ok' } }));
    return;
  }

  response.writeHead(404, { 'content-type': 'application/json' });
  response.end(
    JSON.stringify({
      success: false,
      error: { code: 'NOT_FOUND', message: 'Route not found' },
    }),
  );
});

server.listen(port, '0.0.0.0', () => {
  console.log(`Commerce API listening on port ${port}`);
});
