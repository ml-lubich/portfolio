/**
 * ─── MLBot chat endpoint ──────────────────────────────────────────────
 *
 * Streams an agentic loop (model → tool calls → model → …) over OpenRouter
 * and emits SSE frames the client renders incrementally.
 *
 * Every request passes the adversarial limiter in `lib/ai/rate-limit` first;
 * this endpoint spends real money, so the limiter is the security boundary.
 */

import { NextRequest } from "next/server"
import { runTool, TOOL_SCHEMAS, SYSTEM_PROMPT } from "@/lib/ai/profile-tools"
import { asksForCodingHelp, codingRefusal } from "@/lib/ai/coding-guard"
import { checkRateLimit, clientIp, buildCookie, acquireSlot, COOKIE_NAME } from "@/lib/ai/rate-limit"
import { FollowupStream } from "@/lib/ai/followups"
import { ToolMemo } from "@/lib/ai/tool-memo"
import {
    emptyStreamState,
    fallbackFromToolPayloads,
    finalizeAssistantTurn,
    formatCascadeFailure,
    ingestCompletionChunk,
    type CascadeAttempt,
} from "@/lib/ai/chat-stream"
import { MODELS } from "@/lib/ai/models"
import { SITE_URL } from "@/lib/site-config"

export const runtime = "nodejs"
export const maxDuration = 60

/* Every "it did not work" path says this one line. What actually broke —
   which model 429'd, which slug is retired, how the cascade died — goes to the
   server log; a visitor gets a plain "try later", not a dump of model slugs
   and HTTP statuses. */
const UNAVAILABLE = "AI chat isn't available right now — please try again in a few minutes."

const LIMITS = {
    maxMessageChars: 1000,
    maxHistory: 12,
    maxToolRounds: 4,
    maxTokens: 1200,
} as const

interface ChatMessage {
    role: "user" | "assistant" | "system" | "tool"
    content: string
    tool_calls?: ToolCall[]
    tool_call_id?: string
}

interface ToolCall {
    id: string
    type: "function"
    function: { name: string; arguments: string }
}

export async function POST(req: NextRequest) {
    const gate = checkRateLimit(clientIp(req.headers), req.cookies.get(COOKIE_NAME)?.value)
    if (!gate.ok) {
        return json(
            { error: rateLimitMessage(gate.reason), retryAfter: gate.retryAfterSec },
            429,
            { "Retry-After": String(gate.retryAfterSec) },
        )
    }

    const history = parseHistory(await readJson(req))
    if (history.length === 0) {
        return json({ error: "Send a message." }, 400)
    }

    const latest = [...history].reverse().find((m) => m.role === "user")
    if (latest && asksForCodingHelp(latest.content)) {
        return sseText(codingRefusal("Misha's work — his projects, experience, and how to reach him"))
    }

    const apiKey = process.env.OPENROUTER_API_KEY
    if (!apiKey) return json({ error: UNAVAILABLE }, 503)

    // Request counts alone do not bound concurrent work: one client can hold
    // many streams open at once. Take a slot or refuse.
    const release = acquireSlot(clientIp(req.headers))
    if (!release) {
        return json({ error: "You already have a message in flight. Wait for it to finish." }, 429, {
            "Retry-After": "5",
        })
    }

    const stream = runAgent(history, apiKey, release)
    return new Response(stream, {
        headers: {
            "Content-Type": "text/event-stream; charset=utf-8",
            "Cache-Control": "no-store, no-transform",
            Connection: "keep-alive",
            "Set-Cookie": buildCookie(gate.cookie),
            "X-RateLimit-Remaining": String(gate.remaining),
        },
    })
}

/* ── Agent loop ──────────────────────────────────────────────────────── */

function runAgent(history: ChatMessage[], apiKey: string, release: () => void): ReadableStream<Uint8Array> {
    const encoder = new TextEncoder()

    return new ReadableStream({
        async start(controller) {
            const send = (event: string, data: unknown) => {
                controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`))
            }

            const messages: ChatMessage[] = [{ role: "system", content: SYSTEM_PROMPT }, ...history]

            try {
                /* Scoped to this request: one conversation's lookups, so a
                   later question still gets fresh data. */
                const memo = new ToolMemo()
                const toolPayloads: string[] = []
                // Chart/booking/resume/contact cards render client-side off the tool
                // result — once one lands, an empty final reply is not a failure to
                // recover from. Live 2026-09-18: the chart rendered, then the fallback
                // line "I looked that up but..." printed underneath it anyway.
                let sawVisual = false

                for (let round = 0; round < LIMITS.maxToolRounds; round++) {
                    /* The last round is asked WITHOUT tools. A model that keeps
                       reaching for another lookup burns the budget and the
                       visitor gets an apology while the payloads that answered
                       the question sit in `messages` ("What has Misha built
                       with agents?" — live 2026-09-17). Withholding the tools
                       makes the final round produce prose, not a fifth call. */
                    const lastRound = round === LIMITS.maxToolRounds - 1
                    const reply = await callModel(messages, apiKey, send, !lastRound)
                    const decision = finalizeAssistantTurn(
                        { content: reply.content, tool_calls: reply.tool_calls, followups: reply.followups },
                        toolPayloads,
                        sawVisual,
                    )

                    // Tools keep the loop going. A silent final after a lookup
                    // is not success — write a grounded fallback instead of
                    // `done` with an empty bubble (live 2026-09-14).
                    if (decision.kind !== "tools") {
                        if (decision.kind === "fallback") send("text", decision.text)
                        if (reply.followups?.length) send("followups", reply.followups)
                        send("done", {})
                        controller.close()
                        return
                    }

                    messages.push(reply)

                    for (const call of reply.tool_calls ?? []) {
                        const args = safeParseArgs(call.function.arguments)

                        /* A repeat is served from memory. maxToolRounds caps
                           rounds, not calls — one round can carry several — so
                           without this the model re-asked for the same data
                           until the budget ran out and it gave up. No `tool`
                           event either: nine "Pulling up projects" lines was
                           the same lookup echoed, not nine lookups. */
                        const prior = memo.recall(call.function.name, args)
                        if (prior !== null) {
                            messages.push({
                                role: "tool",
                                tool_call_id: call.id,
                                content: memo.repeatNotice(call.function.name, prior),
                            })
                            continue
                        }

                        send("tool", { name: call.function.name })

                        const result = runTool(call.function.name, args)
                        // Charts render client-side; the model still sees the spec so it
                        // knows what the user is looking at and does not narrate the bars.
                        if ("chart" in result) {
                            send("chart", result.chart)
                            sawVisual = true
                        }
                        // Booking card renders client-side; the model still sees the
                        // spec so it knows the card is on screen and does not paste a URL.
                        if ("booking" in result) {
                            send("booking", result.booking)
                            sawVisual = true
                        }
                        // Same hand-off pattern: the card carries the file and the
                        // address, so the model has nothing left to paste.
                        if ("resume" in result) {
                            send("resume", result.resume)
                            sawVisual = true
                        }
                        if ("contact" in result) {
                            send("contact", result.contact)
                            sawVisual = true
                        }

                        const serialized = JSON.stringify(result).slice(0, 6000)
                        memo.remember(call.function.name, args, serialized)
                        toolPayloads.push(serialized)
                        messages.push({
                            role: "tool",
                            tool_call_id: call.id,
                            content: serialized,
                        })
                    }
                }

                /* Only reachable if the last (tool-free) round returned nothing
                   at all: answer from what the lookups already returned rather
                   than apologising on top of good data — unless a visual already
                   answered the question, in which case silence is the answer. */
                if (!sawVisual) {
                    send("text", toolPayloads.length ? fallbackFromToolPayloads(toolPayloads) : UNAVAILABLE)
                }
                send("done", {})
                controller.close()
            } catch (err) {
                // The cascade failure names every model it tried — useful in the
                // log, meaningless in a chat bubble.
                console.error("[chat] stream failed:", err)
                send("error", { message: UNAVAILABLE })
                controller.close()
            } finally {
                // Always give the concurrency slot back, including on error or
                // client disconnect — otherwise an IP leaks slots until restart.
                release()
            }
        },
    })
}

/** Calls the model, streaming text deltas out as they arrive; returns the assembled reply. */
async function callModel(
    messages: ChatMessage[],
    apiKey: string,
    send: (event: string, data: unknown) => void,
    withTools = true,
): Promise<ChatMessage & { followups?: string[] }> {
    const attempts: CascadeAttempt[] = []
    for (const model of MODELS) {
        try {
            const res = await fetchModel(model, messages, apiKey, withTools)
            const result = await readModelStream(res)
            for (const chunk of result.visibleChunks) send("text", chunk)
            return result.reply
        } catch (err) {
            attempts.push({ model, status: 0, body: err instanceof Error ? err.message.slice(0, 200) : "stream failed" })
        }
    }
    throw new Error(formatCascadeFailure(attempts))
}

async function fetchModel(model: string, messages: ChatMessage[], apiKey: string, withTools: boolean): Promise<Response> {
    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
            method: "POST",
            headers: {
                Authorization: `Bearer ${apiKey}`,
                "Content-Type": "application/json",
                "HTTP-Referer": SITE_URL,
                "X-Title": "MLBot",
            },
            body: JSON.stringify({
                model,
                messages,
                ...(withTools ? { tools: TOOL_SCHEMAS, tool_choice: "auto" } : {}),
                stream: true,
                // Honoured by providers that separate reasoning tokens; models
                // that ignore it are kept out of MODELS entirely.
                reasoning: { exclude: true },
                max_tokens: LIMITS.maxTokens,
                temperature: 0.3,
            }),
    })
    if (!res.ok || !res.body) {
        const body = (await res.text()).slice(0, 200)
        throw Object.assign(new Error(body || "No response body"), { status: res.status })
    }
    return res
}

/** Buffer each provider response until it completes so failed streams can fall back cleanly. */
async function readModelStream(res: Response): Promise<{
    reply: ChatMessage & { followups?: string[] }
    visibleChunks: string[]
}> {
    const reader = res.body?.getReader()
    if (!reader) throw new Error("No response body from the model.")
    const decoder = new TextDecoder()
    let buffer = ""
    const visibleChunks: string[] = []
    const followupFilter = new FollowupStream()
    const state = emptyStreamState()
    for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split("\n")
        buffer = lines.pop() ?? ""
        for (const line of lines) {
            if (!line.startsWith("data: ")) continue
            const payload = line.slice(6).trim()
            if (payload === "[DONE]") continue
            let parsed: unknown
            try { parsed = JSON.parse(payload) } catch { continue }
            const before = state.content
            ingestCompletionChunk(state, parsed)
            const added = state.content.slice(before.length)
            if (added) {
                const visible = followupFilter.push(added)
                if (visible) visibleChunks.push(visible)
            }
        }
    }
    const { tail, followups } = followupFilter.finish()
    if (tail) visibleChunks.push(tail)
    const calls = [...state.toolCalls.values()].filter((c) => c.function.name)
    return {
        visibleChunks,
        reply: {
            role: "assistant",
            content: state.content,
            ...(calls.length ? { tool_calls: calls } : {}),
            ...(followups.length ? { followups } : {}),
        },
    }
}

/* ── Input handling ──────────────────────────────────────────────────── */

async function readJson(req: NextRequest): Promise<unknown> {
    try {
        return await req.json()
    } catch {
        return {}
    }
}

/** Trusts nothing from the client: roles, lengths and history depth are all clamped. */
function parseHistory(body: unknown): ChatMessage[] {
    if (typeof body !== "object" || body === null) return []
    const raw = (body as { messages?: unknown }).messages
    if (!Array.isArray(raw)) return []

    const clean: ChatMessage[] = []
    for (const m of raw.slice(-LIMITS.maxHistory)) {
        if (typeof m !== "object" || m === null) continue
        const { role, content } = m as { role?: unknown; content?: unknown }
        // Only user/assistant turns survive — a client cannot inject a system prompt.
        if (role !== "user" && role !== "assistant") continue
        if (typeof content !== "string" || !content.trim()) continue
        clean.push({ role, content: content.slice(0, LIMITS.maxMessageChars) })
    }
    return clean
}

function safeParseArgs(raw: string): Record<string, unknown> {
    try {
        const parsed = JSON.parse(raw || "{}")
        return typeof parsed === "object" && parsed !== null ? parsed : {}
    } catch {
        return {}
    }
}

function rateLimitMessage(reason: "burst" | "cookie" | "ip" | "global" | "replay"): string {
    if (reason === "burst") return "Slow down a moment — too many messages at once."
    if (reason === "global") return "MLBot is at capacity right now. Try again later."
    if (reason === "replay") return "That session looks stale. Reload the page and try again."
    return "You've hit the hourly message limit. Try again a bit later, or email Misha directly."
}

function sseText(text: string): Response {
    const body = `event: text\ndata: ${JSON.stringify(text)}\n\nevent: done\ndata: {}\n\n`
    return new Response(body, {
        headers: {
            "Content-Type": "text/event-stream; charset=utf-8",
            "Cache-Control": "no-store, no-transform",
            Connection: "keep-alive",
        },
    })
}

function json(body: unknown, status: number, headers: Record<string, string> = {}) {
    return new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json", ...headers },
    })
}
