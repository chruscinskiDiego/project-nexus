import { IncomingMessage, ServerResponse, type Server } from 'node:http';
import { Duplex } from 'node:stream';
import type { Socket } from 'node:net';

/** Exercise the real Express/Nest HTTP pipeline without opening a listening socket. */
export async function request(server: Server, url: string) {
  const chunks: Buffer[] = [];
  const socket = new Duplex({
    read() {},
    write(chunk: Buffer, _encoding, callback) {
      chunks.push(Buffer.from(chunk));
      callback();
    },
  });
  // IncomingMessage types require Socket; the HTTP pipeline only uses its Duplex interface.
  const memorySocket = socket as unknown as Socket;
  const req = new IncomingMessage(memorySocket);
  req.method = 'GET';
  req.url = url;
  req.push(null);
  const res = new ServerResponse(req);
  res.assignSocket(memorySocket);
  await new Promise<void>((resolve, reject) => {
    res.once('finish', resolve);
    res.once('error', reject);
    server.emit('request', req, res);
  });
  const raw = Buffer.concat(chunks).toString('utf8');
  socket.destroy();

  return {
    status: res.statusCode,
    headers: res.getHeaders(),
    body: JSON.parse(raw.slice(raw.indexOf('\r\n\r\n') + 4)) as unknown,
  };
}
