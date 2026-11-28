import { SERVER_INFO, DEFAULT_PROTOCOL_VERSION } from "./config.js";
import { TOOLS, callTool } from "./tools.js";

const ok = (id, result) => ({ jsonrpc: "2.0", id, result });
const err = (id, code, message) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

// Handles one JSON-RPC message. Returns a response object, or null for notifications.
// makeCtx() is called lazily, only for tools/call, so the token is read only when needed.
export async function handleMessage(msg, makeCtx) {
  if (!msg || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    return err(msg?.id, -32600, "Invalid Request");
  }
  const isNotification = msg.id === undefined;
  if (isNotification) return null;

  switch (msg.method) {
    case "initialize":
      return ok(msg.id, {
        protocolVersion: msg.params?.protocolVersion || DEFAULT_PROTOCOL_VERSION,
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions:
          "@bada.seal 인스타 계정용 도구입니다. 게시는 create_post → 사용자 승인 → publish_post 순서로만 하고, 답글도 사용자 승인 후에만 보내세요.",
      });
    case "ping":
      return ok(msg.id, {});
    case "tools/list":
      return ok(msg.id, { tools: TOOLS });
    case "tools/call": {
      const name = msg.params?.name;
      if (!TOOLS.some((t) => t.name === name)) return err(msg.id, -32602, `Unknown tool: ${name}`);
      let ctx;
      try {
        ctx = await makeCtx();
      } catch (e) {
        return ok(msg.id, { content: [{ type: "text", text: e.userMessage || e.message }], isError: true });
      }
      return ok(msg.id, await callTool(name, msg.params?.arguments || {}, ctx));
    }
    default:
      return err(msg.id, -32601, `Method not found: ${msg.method}`);
  }
}
