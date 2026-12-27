import net from 'net';

/**
 * Where the RabbitMQ of the tests is: a real one, since what is tested is what the broker does
 * with the messages
 */
export const NATS_URL = process.env.NATS_URL ?? 'nats://127.0.0.1:4222';

/**
 * Fails with what to do about it, rather than with thirty seconds of connection errors
 */
export async function assertNatsIsReachable() {
  const { hostname, port } = new URL(NATS_URL);
  await new Promise<void>((resolve, reject) => {
    const socket = net.connect({ host: hostname, port: Number(port || 4222), timeout: 2000 });
    const fail = () => {
      socket.destroy();
      reject(
        new Error(
          `These tests need a NATS server with JetStream (nats-server -js): none answers at ${NATS_URL}. Start one, or set NATS_URL`,
        ),
      );
    };
    socket.once('connect', () => {
      socket.end();
      resolve();
    });
    socket.once('error', fail);
    socket.once('timeout', fail);
  });
}
