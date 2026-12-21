import 'dotenv/config';
import path from 'node:path';

import { createApp } from './app.js';
import {
  createEmbeddedPostgresDb,
  createPostgresDb,
  type DbClient,
  initDatabaseSchema,
} from './config/database.js';
import { loadEnv, resolveUploadsDir } from './config/env.js';
import { seedDatabase } from './db/seed.js';

async function main() {
  const env = loadEnv();

  let db: DbClient;
  let dbMode: string;

  if (env.DATABASE_URL) {
    db = createPostgresDb(env.DATABASE_URL, env.PGSSL);
    dbMode = 'PostgreSQL (pg.Pool)';
  } else {
    const dataDir = path.resolve(process.cwd(), env.PGLITE_DATA_DIR);
    db = await createEmbeddedPostgresDb(dataDir);
    dbMode = `Embedded Local PostgreSQL (PGlite @ ${dataDir})`;
  }

  await initDatabaseSchema(db);
  await seedDatabase(db);
  console.log(`${dbMode} connected, 19-table schema synced & seed data ready`);

  const app = createApp(db, {
    uploadsDir: resolveUploadsDir(env.UPLOADS_DIR),
    corsOrigin: env.CORS_ORIGIN,
  });

  const server = app.listen(env.PORT, '0.0.0.0', () => {
    console.log(`Nearby360 API (/api & /api/v1) running on http://localhost:${env.PORT}`);
    console.log(`Android Emulator API URL: http://10.0.2.2:${env.PORT}`);
  });

  const shutdown = () => {
    server.close(async () => {
      await db.close();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Failed to start Nearby360 backend:', err);
  process.exit(1);
});
