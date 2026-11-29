import { env } from 'cloudflare:workers';
import { httpServerHandler } from 'cloudflare:node';

// expose bindings to the CommonJS Express code before it loads
globalThis.CF_ENV = env;
await import('./server.js');

export default httpServerHandler({ port: 3001 });
