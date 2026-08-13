import { app } from './app.js';
import { connectDB } from './config/db.js';
import { assertRequiredEnv, env } from './config/env.js';

const start = async () => {
  assertRequiredEnv();
  await connectDB();

  app.listen(env.PORT, () => {
    console.log(`API listening on port ${env.PORT}`);
  });
};

start().catch((error) => {
  console.error('Failed to start API:', error);
  process.exit(1);
});
