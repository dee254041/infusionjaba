import { cpSync, existsSync, mkdirSync } from "node:fs"
import { join } from "node:path"

const root = process.cwd()
const standalone = join(root, ".next", "standalone")
if (!existsSync(standalone)) {
  console.error("Standalone server was not produced. Check next.config output.")
  process.exit(1)
}

mkdirSync(join(standalone, ".next"), { recursive: true })
cpSync(join(root, ".next", "static"), join(standalone, ".next", "static"), { recursive: true })
const pub = join(root, "public")
if (existsSync(pub)) {
  cpSync(pub, join(standalone, "public"), { recursive: true })
}
console.log("Standalone server is ready.")
