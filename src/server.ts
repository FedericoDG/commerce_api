import { createApp } from './app.js';
import { disconnectDatabase } from './config/database.js';
import { getEnv } from './config/env.js';

function start(): void {
  const env = getEnv();
  const app = createApp();

  const server = app.listen(env.PORT, () => {
    console.log(`Commerce API listening on port ${env.PORT}`);
  });

  const shutdown = (signal: string): void => {
    console.log(`Received ${signal}, shutting down`);
    server.close(() => {
      void disconnectDatabase().finally(() => {
        process.exit(0);
      });
    });
  };

  process.on('SIGINT', () => {
    shutdown('SIGINT');
  });
  process.on('SIGTERM', () => {
    shutdown('SIGTERM');
  });
}

try {
  start();
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Failed to start server');
  process.exit(1);
}
