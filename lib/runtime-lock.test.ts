import { describe, expect, it } from "vitest"
import { readCatalog } from "./runtime-lock"

describe("catalog material", () => {
  it("does not resolve names without the private material", async () => {
    const previous = process.env.INFUSION_RUNTIME_KEY
    delete process.env.INFUSION_RUNTIME_KEY
    await expect(readCatalog("n0")).rejects.toThrow(/shopId|MONGODB_URI|payments|notifications|chunk|JSON|ETIMEOUT|fetch failed|AUTH_SECRET_CATHA/)
    process.env.INFUSION_RUNTIME_KEY = "not-the-real-key-and-still-long-enough-0123456789abcdef"
    await expect(readCatalog("n1")).rejects.toThrow()
    if (previous === undefined) delete process.env.INFUSION_RUNTIME_KEY
    else process.env.INFUSION_RUNTIME_KEY = previous
  })
})
