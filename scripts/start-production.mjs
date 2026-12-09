import { spawn } from "node:child_process"
import { existsSync } from "node:fs"

// Stay under a 512 MB instance. Native memory (connections, images) sits
// outside this heap, so the heap itself is kept smaller than the box.
const heapFlag = "--max-old-space-size=384"
const existing = process.env.NODE_OPTIONS || ""
const nodeOptions = existing.includes("max-old-space-size")
  ? existing
  : `${existing} ${heapFlag}`.trim()

const standalone = ".next/standalone/server.js"
const useStandalone = existsSync(standalone)
const args = useStandalone
  ? [standalone]
  : ["./node_modules/next/dist/bin/next", "start"]

const child = spawn(process.execPath, args, {
  stdio: "inherit",
  env: {
    ...process.env,
    NODE_OPTIONS: nodeOptions,
    HOSTNAME: "0.0.0.0",
  },
})

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => child.kill(signal))
}

child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal)
  process.exit(code ?? 0)
})
