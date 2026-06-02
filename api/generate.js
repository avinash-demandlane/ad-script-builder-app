import { buildUserMessage, buildAssembleInstruction, parseJsonFromText } from "./lib/relay.mjs";

const DEFAULT_MODEL = "claude-sonnet-4-6";
const ANTHROPIC_VERSION = "2023-06-01";

async function parseBody(req) {
  if (req.body && typeof req.body === "object") {
    return req.body;
  }

  if (typeof req.body === "string") {
    return JSON.parse(req.body || "{}");
  }

  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }

  const text = Buffer.concat(chunks).toString("utf8");
  return text ? JSON.parse(text) : {};
}

function respond(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.end(JSON.stringify(payload));
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    respond(res, 405, { ok: false, error: "Method not allowed" });
    return;
  }

  let body;
  try {
    body = await parseBody(req);
  } catch (error) {
    respond(res, 400, { ok: false, error: "Invalid JSON body", detail: error.message });
    return;
  }

  const hasFields = Array.isArray(body.fields) && body.fields.length > 0;

  let userMessage = buildUserMessage(body.context || {});
  if (hasFields) {
    userMessage += "\n\n" + buildAssembleInstruction(body.fields);
  }

  if (!process.env.ANTHROPIC_API_KEY) {
    let text;
    let parsed;
    if (hasFields) {
      parsed = {};
      for (const field of body.fields) {
        parsed[field.key] = "[demo] " + (field.label || field.key);
      }
      text = "";
    } else {
      parsed = null;
      text = "[demo] " + String(body.system || "").slice(0, 120);
    }
    respond(res, 200, { ok: true, mode: "demo", text, parsed });
    return;
  }

  const model = process.env.CLAUDE_MODEL || DEFAULT_MODEL;

  try {
    const anthropicResponse = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": process.env.ANTHROPIC_API_KEY,
        "anthropic-version": ANTHROPIC_VERSION
      },
      body: JSON.stringify({
        model,
        max_tokens: body.maxTokens || 2400,
        temperature: body.temperature ?? 0.55,
        system: typeof body.system === "string" ? body.system : "",
        messages: [
          {
            role: "user",
            content: userMessage
          }
        ]
      })
    });

    const payload = await anthropicResponse.json().catch(() => ({}));

    if (!anthropicResponse.ok) {
      respond(res, anthropicResponse.status, {
        ok: false,
        mode: "claude",
        error: payload?.error?.message || "Anthropic request failed",
        detail: payload
      });
      return;
    }

    const text = Array.isArray(payload.content)
      ? payload.content.filter((block) => block.type === "text").map((block) => block.text).join("\n").trim()
      : "";

    respond(res, 200, {
      ok: true,
      mode: "claude",
      model,
      text,
      parsed: hasFields ? parseJsonFromText(text) : null,
      usage: payload.usage ?? null,
      requestId: anthropicResponse.headers.get("request-id")
    });
  } catch (error) {
    respond(res, 500, {
      ok: false,
      mode: "claude",
      error: "Generation failed",
      detail: error.message
    });
  }
}
