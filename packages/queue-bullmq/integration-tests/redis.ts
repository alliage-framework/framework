import net from 'net';

/**
 * Where the Redis of the tests is: a real one, since what is tested is what BullMQ does with it
 */
export const REDIS_URL = process.env.REDIS_URL ?? 'redis://127.0.0.1:6379';

/**
 * Fails with what to do about it, rather than with thirty seconds of connection errors
 */
export async function assertRedisIsReachable() {
  const { hostname, port } = new URL(REDIS_URL);
  await new Promise<void>((resolve, reject) => {
    const socket = net.connect({ host: hostname, port: Number(port || 6379), timeout: 2000 });
    const fail = () => {
      socket.destroy();
      reject(
        new Error(
          `These tests need a Redis server: none answers at ${REDIS_URL}. Start one, or set REDIS_URL`,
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
