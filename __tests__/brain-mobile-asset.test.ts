/**
 * Mobile brain rendering: keep the WebGL brain visible on phones, but use the
 * full edge set. A decimated mesh made the brain look like disconnected
 * strokes; the mobile flag still controls the existing rendering behavior.
 */

import { describe, it, expect } from "vitest"
import fs from "fs"
import path from "path"

const ROOT = path.resolve(__dirname, "..")
const hero = fs.readFileSync(path.join(ROOT, "components/hero/index.tsx"), "utf8")
const brainIndex = fs.readFileSync(path.join(ROOT, "components/brain/index.tsx"), "utf8")
const wireframe = fs.readFileSync(path.join(ROOT, "components/brain/brain-wireframe.tsx"), "utf8")
const useBrainData = fs.readFileSync(path.join(ROOT, "components/brain/use-brain-data.ts"), "utf8")

describe("mobile brain payload wiring", () => {
  it("keeps the full-fidelity brain binary on mobile", () => {
    expect(useBrainData).toContain('const DESKTOP_BIN_URL = "/brain.bin"')
    expect(useBrainData).toContain("const MOBILE_BIN_URL = DESKTOP_BIN_URL")
  })

  it("threads isMobile from the hero's existing mobile convention into Brain3D", () => {
    expect(hero).toMatch(/<Brain3D[\s\S]*?isMobile=\{mobilePerformanceMode\}/)
  })

  it("Brain3D forwards isMobile down to BrainWireframe", () => {
    expect(brainIndex).toMatch(/<BrainWireframe\s+isMobile=\{isMobile\}\s*\/>/)
  })

  it("BrainWireframe forwards isMobile into useBrainData", () => {
    expect(wireframe).toMatch(/useBrainData\(isMobile\)/)
  })
})
