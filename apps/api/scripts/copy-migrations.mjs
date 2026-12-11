// tsc only compiles .ts; the SQL migrations must sit next to the compiled runner.
import { cpSync } from "node:fs";
cpSync("src/db/migrations", "dist/db/migrations", { recursive: true });
