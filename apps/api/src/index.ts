import { env } from "./env.js";
import { createApp } from "./app.js";
import { runMigrations } from "./db/run-migrations.js";
import { failInterruptedVersions } from "./ingest/pipeline.js";

// Migrations on every start: a fresh deploy or `docker compose up` needs no manual step.
for (const f of await runMigrations()) console.log(`applied ${f}`);
await failInterruptedVersions();

createApp().listen(env.PORT, () => console.log(`api listening on :${env.PORT}`));
