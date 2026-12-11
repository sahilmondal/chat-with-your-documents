import { defineConfig } from "orval";

export default defineConfig({
  doclens: {
    input: { target: "../../apps/api/openapi.json" },
    output: {
      target: "./src/generated/api.ts",
      schemas: "./src/generated/models",
      client: "react-query",
      mock: false,
      clean: true,
      prettier: false,
      override: {
        mutator: { path: "./src/mutator.ts", name: "apiMutator" },
        query: { useQuery: true, useMutation: true },
      },
    },
  },
});
