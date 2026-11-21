// Child process for sign-processor-http.test.ts: serves the container's sign
// routes on a free port and prints it. It runs with --conditions=react-server,
// as the processor container does, so the signing thread can load server code.
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { isSignPath } from '../../src/lib/sign/processor-contract';
import { handleSignProcessorRequest } from '../../scripts/sign-processor-http';

const server = createServer((request, response) => {
  if (request.method === 'POST' && isSignPath(request.url)) {
    void handleSignProcessorRequest(request.url, request, response);
    return;
  }
  response.writeHead(404).end();
});
server.listen(0, '127.0.0.1', () => {
  process.stdout.write(`${JSON.stringify({ port: (server.address() as AddressInfo).port })}\n`);
});
process.on('SIGTERM', () => server.close(() => process.exit(0)));
