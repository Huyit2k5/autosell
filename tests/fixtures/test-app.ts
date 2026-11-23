import { spawn } from "node:child_process";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { resolve } from "node:path";
import { createBedrockFixture } from "./bedrock";

export const testPaymentSecret = "isolated-autosell-e2e-webhook-secret";

export async function startTestApp(environment: NodeJS.ProcessEnv) {
  const useLiveModel = environment.TEST_AI_LIVE === "1" || environment.TEST_BEDROCK_LIVE === "1";
  const fixture = useLiveModel ? undefined : createBedrockFixture();
  let port: number | undefined;
  if (fixture) {
    fixture.listen(0, "127.0.0.1");
    await once(fixture, "listening");
    port = (fixture.address() as AddressInfo).port;
  }
  const url = new URL(environment.APP_ORIGIN || "http://localhost:3100");
  const app = spawn(process.execPath, [resolve("node_modules/next/dist/bin/next"), "start", "--hostname", "127.0.0.1", "--port", url.port], {
    env: { ...environment, AUTOSELL_BEDROCK_FIXTURE_PORT: port ? String(port) : "" }, stdio: "inherit",
  });
  const finished = once(app, "exit");
  async function close() {
    if (app.exitCode === null && app.signalCode === null) app.kill();
    fixture?.closeAllConnections();
    fixture?.close();
    await finished;
  }
  return { finished, close, fixture: Boolean(fixture) };
}
