import { writeFileSync } from "node:fs";
import { buildOpenApiDocument } from "./registry.js";

// Offline snapshot for Orval codegen: imports the registry only (no DB, no env needed).
const out = new URL("../../openapi.json", import.meta.url);
writeFileSync(out, `${JSON.stringify(buildOpenApiDocument(), null, 2)}\n`);
console.log(`Wrote ${out.pathname}`);
