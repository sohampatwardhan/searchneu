import { checkRateLimit } from "@vercel/firewall";

/**
 * Vercel Firewall rule id. Publish a `@vercel/firewall` rule with this id
 * when hosting is chosen. Until then, and whenever the check throws or the
 * rule is missing, the route fails open.
 */
export const MCP_RATE_LIMIT_ID = "searchneu-mcp";

export interface RateLimitDecision {
  rateLimited: boolean;
  error?: "not-found" | "blocked";
}

export type RateLimitCheck = (
  ruleId: string,
  options: { request: Request; timeout: number },
) => Promise<RateLimitDecision>;

const defaultCheck: RateLimitCheck = (ruleId, options) =>
  checkRateLimit(ruleId, options);

/**
 * Returns a response when the request must stop, or null when it may proceed.
 * `not-found`, timeouts, and thrown errors fail open. `blocked` does not.
 */
export async function guardMcpRequest(
  request: Request,
  check: RateLimitCheck = defaultCheck,
): Promise<Response | null> {
  try {
    const result = await check(MCP_RATE_LIMIT_ID, {
      request,
      timeout: 1000,
    });
    if (result.error === "blocked") {
      return Response.json(
        { error: "blocked", ruleId: MCP_RATE_LIMIT_ID },
        { status: 403 },
      );
    }
    if (result.error === "not-found") return null;
    if (result.rateLimited) {
      return Response.json(
        { error: "rate_limited", ruleId: MCP_RATE_LIMIT_ID },
        { status: 429 },
      );
    }
    return null;
  } catch {
    return null;
  }
}
