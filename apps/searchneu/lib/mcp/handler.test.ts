import assert from "node:assert/strict";
import { test } from "node:test";
import { memoryCatalog } from "./fixtures";
import { TOOL_NAMES, createSearchneuMcpHandler } from "./server";

test("initialize and tools/list expose the catalog tools", async () => {
  const handler = createSearchneuMcpHandler(memoryCatalog());
  const init = await rpc(handler, "initialize", {
    protocolVersion: "2025-03-26",
    capabilities: {},
    clientInfo: { name: "searchneu-test", version: "0.0.0" },
  });
  assert.equal(init.status, 200);
  assert.equal(init.body.result.serverInfo.name, "searchneu");

  const listed = await rpc(handler, "tools/list", {});
  assert.equal(listed.status, 200);
  const names = (listed.body.result.tools as { name: string }[]).map(
    (tool) => tool.name,
  );
  assert.deepEqual(names.sort(), [...TOOL_NAMES].sort());

  const called = await rpc(handler, "tools/call", {
    name: "list_terms",
    arguments: {},
  });
  assert.equal(called.status, 200);
  const text = called.body.result.content[0].text as string;
  assert.match(text, /2027301/);
});

async function rpc(
  handler: (request: Request) => Promise<Response>,
  method: string,
  params: unknown,
) {
  const response = await handler(
    new Request("http://localhost/api/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
  );
  const raw = await response.text();
  const dataLine = raw
    .split("\n")
    .filter((line) => line.startsWith("data:"))
    .at(-1);
  const body = JSON.parse(dataLine ? dataLine.slice("data:".length) : raw) as {
    result: {
      serverInfo: { name: string };
      tools: { name: string }[];
      content: { text: string }[];
    };
  };
  return { status: response.status, body, raw };
}
