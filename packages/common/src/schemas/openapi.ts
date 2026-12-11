import { extendZodWithOpenApi } from "@asteasolutions/zod-to-openapi";
import { z } from "zod";

// Registers `.openapi()` on zod schemas; imported first by every schema module.
extendZodWithOpenApi(z);
