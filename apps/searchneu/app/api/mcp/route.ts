import { createDalCatalog } from "@/lib/mcp/dal-catalog";
import { guardMcpRequest } from "@/lib/mcp/rate-limit";
import { createSearchneuMcpHandler } from "@/lib/mcp/server";

const mcp = createSearchneuMcpHandler(createDalCatalog());

async function handler(request: Request): Promise<Response> {
  const denied = await guardMcpRequest(request);
  if (denied) return denied;
  return mcp(request);
}

export { handler as GET, handler as POST };

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
