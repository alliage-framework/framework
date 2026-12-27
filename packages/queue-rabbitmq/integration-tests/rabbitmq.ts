import net from 'net';

/**
 * Where the RabbitMQ of the tests is: a real one, since what is tested is what the broker does
 * with the messages
 */
export const AMQP_URL = process.env.AMQP_URL ?? 'amqp://guest:guest@127.0.0.1:5672';

/**
 * Fails with what to do about it, rather than with thirty seconds of connection errors
 */
export async function assertRabbitMQIsReachable() {
  const { hostname, port } = new URL(AMQP_URL);
  await new Promise<void>((resolve, reject) => {
    const socket = net.connect({ host: hostname, port: Number(port || 5672), timeout: 2000 });
    const fail = () => {
      socket.destroy();
      reject(
        new Error(
          `These tests need a RabbitMQ server: none answers at ${AMQP_URL}. Start one, or set AMQP_URL`,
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
