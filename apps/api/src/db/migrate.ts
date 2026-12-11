import { pool } from "./pool.js";
import { runMigrations } from "./run-migrations.js";

try {
  const applied = await runMigrations();
  for (const f of applied) console.log(`applied ${f}`);
  console.log("migrations up to date");
} catch (err) {
  console.error(err);
  process.exitCode = 1;
} finally {
  await pool.end();
}
