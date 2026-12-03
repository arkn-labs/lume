// Forwards a fixed local port to the instance's port, which changes on every start. The app's server address is
// fixed into its bundle, so with a fixed port a compiled app kept in the cache still finds the instance.
// Usage: node ponte.mjs <fixed port> <instance port>
import { connect, createServer } from 'node:net';

const [from, to] = process.argv.slice(2).map(Number);
if (!from || !to) { console.error('usage: node ponte.mjs <fixed port> <instance port>'); process.exit(1); }

createServer(client => {
  const server = connect(to, '127.0.0.1');
  client.pipe(server).pipe(client);
  const close = () => { client.destroy(); server.destroy(); };
  client.on('error', close);
  server.on('error', close);
}).listen(from, '127.0.0.1', () => console.log(`127.0.0.1:${from} -> 127.0.0.1:${to}`));
