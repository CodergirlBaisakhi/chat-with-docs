// Starts the API and the web app in one container and stops if either one dies,
// so the host restarts the whole thing instead of leaving half an app running.
import { spawn } from "node:child_process";

const publicPort = process.env.PORT ?? "3000"; // what the host routes traffic to
const children = [
  // The API stays private on localhost; only the web app is exposed. Heap caps keep both
  // processes inside a 512 MB container.
  ["api", ["--max-old-space-size=230", "apps/api/dist/index.js"], { PORT: "4000" }],
  ["web", ["--max-old-space-size=120", "web/apps/web/server.js"], { PORT: publicPort, HOSTNAME: "0.0.0.0" }],
].map(([name, args, env]) => {
  const child = spawn(process.execPath, args, { stdio: "inherit", env: { ...process.env, ...env } });
  child.on("exit", (code, signal) => {
    console.error(`${name} exited (${signal ?? code}); stopping.`);
    shutdown(code ?? 1);
  });
  return child;
});

let stopping = false;
function shutdown(code) {
  if (stopping) return;
  stopping = true;
  for (const c of children) c.kill("SIGTERM");
  setTimeout(() => process.exit(code), 3000).unref();
}
for (const sig of ["SIGTERM", "SIGINT"]) process.on(sig, () => shutdown(0));
