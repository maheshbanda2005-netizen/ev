import { app } from './app.js';
import { env } from './config/env.js';

const server = app.listen(env.port, () => {
  console.log(`[api] EV Care & Charge API listening on http://localhost:${env.port}`);
  console.log(`[api] Environment: ${env.nodeEnv} | Database: ${env.dbPath}`);
});

function shutdown(signal: string): void {
  console.log(`[api] ${signal} received, shutting down...`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
