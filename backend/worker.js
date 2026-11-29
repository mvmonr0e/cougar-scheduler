import { httpServerHandler } from 'cloudflare:node';
import './server.js';

//const PORT = Number(process.env.PORT);

export default httpServerHandler({ port: 3001 });
