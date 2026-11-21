import { startTestApp } from "./test-app";

async function main() {
  const app = await startTestApp(process.env);
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => { void app.close(); });
  const [code] = await app.finished;
  await app.close();
  process.exitCode = typeof code === "number" ? code : 1;
}

void main().catch(error => { console.error(error); process.exitCode = 1; });
