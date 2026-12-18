import { pathToFileURL } from 'node:url';
import { createServer } from 'node:http';

// Independent loopback service for testing the live gateway without external access.
export const fixture = createServer((request, response) => {
  const routes = new Map([
    ['/system/status', { connected: true, environment: 'Loopback fixture', serverTime: null, message: 'Integration test only' }],
    ['/items', [{ id: 'fixture-1' }, { id: 'fixture-2' }]],
  ]);
  const status = request.method !== 'GET' ? 405 : routes.has(request.url) ? 200 : 404;
  response.writeHead(status, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify(routes.get(request.url) ?? { message: 'No fixture for this request' }));
});

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  fixture.listen(5187, '127.0.0.1', () => console.log('Read-only fixture at http://127.0.0.1:5187'));
}
