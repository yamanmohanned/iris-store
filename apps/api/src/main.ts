import { createApp } from './create-app.js';
import { ENV, type Env } from './config/config.module.js';

// optional .env in the working directory (local runs); containers pass real environment variables
try {
  process.loadEnvFile();
} catch {
  /* no .env file */
}

const app = await createApp();
const env = app.get<Env>(ENV);
await app.listen(env.API_PORT, env.API_HOST);
