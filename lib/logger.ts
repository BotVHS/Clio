import pino from "pino";

// No transport: pino writes directly to stdout via SonicBoom (no worker threads).
// Using pino/file or pino-pretty transports causes "worker has exited" errors
// in Next.js App Router RSC environment because thread-stream workers are killed
// when the route handler finishes.
export const logger = pino({
  level: process.env.NODE_ENV === "production" ? "info" : "debug",
});
