import assert from "node:assert/strict";
import { test } from "node:test";
import { MCP_RATE_LIMIT_ID, guardMcpRequest } from "./rate-limit";

const request = new Request("http://localhost/api/mcp", { method: "POST" });

test("returns 429 when the firewall limits the request", async () => {
  const response = await guardMcpRequest(request, async (ruleId) => {
    assert.equal(ruleId, MCP_RATE_LIMIT_ID);
    return { rateLimited: true };
  });
  assert.equal(response?.status, 429);
  assert.deepEqual(await response?.json(), {
    error: "rate_limited",
    ruleId: MCP_RATE_LIMIT_ID,
  });
});

test("returns 403 when the firewall blocks the request", async () => {
  const response = await guardMcpRequest(request, async () => ({
    rateLimited: true,
    error: "blocked",
  }));
  assert.equal(response?.status, 403);
});

test("fails open when the rule is missing or the check throws", async () => {
  const missing = await guardMcpRequest(request, async () => ({
    rateLimited: false,
    error: "not-found",
  }));
  const thrown = await guardMcpRequest(request, async () => {
    throw new Error("firewall unavailable");
  });
  const dev = await guardMcpRequest(request);
  assert.equal(missing, null);
  assert.equal(thrown, null);
  assert.equal(dev, null);
});
