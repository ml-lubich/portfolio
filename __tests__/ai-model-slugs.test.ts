import { describe, expect, it } from "vitest"
import { MODELS } from "@/lib/ai/models"

const NETWORK_GATED = Boolean(process.env.VERCEL)
const FREE_MODELS = ["meta/muse-ember-1.1:free", "openrouter/free"]

describe("free-only chat model cascade", () => {
  it("uses only the verified zero-cost roster", () => {
    expect([...MODELS]).toEqual(FREE_MODELS)
  })

  it("has no duplicate entries", () => {
    expect(new Set(MODELS).size).toBe(MODELS.length)
  })

  it.skipIf(NETWORK_GATED)(
    "every declared model supports tools and has zero input/output pricing",
    async () => {
      const res = await fetch("https://openrouter.ai/api/v1/models")
      expect(res.ok, `OpenRouter catalogue fetch: ${res.status}`).toBe(true)
      const catalogue = (await res.json()).data as Array<{
        id: string
        pricing?: { prompt?: string; completion?: string }
        supported_parameters?: string[]
      }>
      const byId = new Map(catalogue.map((model) => [model.id, model]))

      for (const id of MODELS) {
        const entry = byId.get(id)
        expect(entry, `${id} is not in the OpenRouter catalogue`).toBeDefined()
        expect(entry!.supported_parameters ?? []).toContain("tools")
        expect(Number(entry!.pricing?.prompt), `${id} prompt cost`).toBe(0)
        expect(Number(entry!.pricing?.completion), `${id} completion cost`).toBe(0)
      }
    },
    30_000,
  )
})
