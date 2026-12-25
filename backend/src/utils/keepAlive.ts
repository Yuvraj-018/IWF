import { waitUntil } from "@vercel/functions";

/**
 * Lets work that nobody waits for (an email, a counter) finish after the reply is sent. Vercel may stop
 * a function as soon as it has answered; elsewhere this changes nothing.
 */
export function keepAlive<T>(work: Promise<T>): Promise<T> {
  try {
    waitUntil(work.catch(() => undefined));
  } catch {
    // Not on Vercel: the process keeps running anyway.
  }
  return work;
}
