import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const routeDir = path.resolve(here, "../../app/api/mcp");

const forbidden =
  /@\/lib\/dal\/(trackers|audits|rooms)|twilio|better-auth|@\/lib\/auth|\/api\/update/;

test("MCP source stays off user data, auth, and Banner clients", () => {
  const files = [
    ...readdirSync(here)
      .filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"))
      .map((name) => path.join(here, name)),
    ...readdirSync(routeDir)
      .filter((name) => name.endsWith(".ts"))
      .map((name) => path.join(routeDir, name)),
  ];
  assert.ok(files.length > 0);
  for (const file of files) {
    const source = readFileSync(file, "utf8");
    const imports = source
      .split("\n")
      .filter((line) => line.includes("from ") || line.includes("import("));
    for (const line of imports) {
      assert.equal(forbidden.test(line), false, `${file}: ${line}`);
    }
  }

  const adapter = readFileSync(path.join(here, "dal-catalog.ts"), "utf8");
  const dalImports = [...adapter.matchAll(/@\/lib\/dal\/([a-z0-9-]+)/g)].map(
    (match) => match[1],
  );
  assert.deepEqual(dalImports.sort(), [
    "campuses",
    "catalog-courses",
    "courses",
    "nupaths",
    "sections",
    "subjects",
    "terms",
  ]);

  const others = files.filter((file) => !file.endsWith("dal-catalog.ts"));
  for (const file of others) {
    assert.equal(
      readFileSync(file, "utf8").includes("@/lib/dal/"),
      false,
      file,
    );
  }
});

test("the route exports the streamable handler", () => {
  const source = readFileSync(path.join(routeDir, "route.ts"), "utf8");
  assert.match(source, /export \{ handler as GET, handler as POST \}/);
  assert.match(source, /export const runtime = "nodejs"/);
  assert.match(source, /export const dynamic = "force-dynamic"/);
  assert.match(source, /guardMcpRequest/);
  assert.match(source, /createSearchneuMcpHandler/);
  const server = readFileSync(path.join(here, "server.ts"), "utf8");
  assert.match(server, /createMcpHandler/);
  const limit = readFileSync(path.join(here, "rate-limit.ts"), "utf8");
  assert.match(limit, /searchneu-mcp/);
  assert.match(limit, /checkRateLimit/);
});
