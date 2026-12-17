import {defineConfig} from "vitest/config";
export default defineConfig({
  resolve:{tsconfigPaths:true,alias:{"server-only":new URL("./src/test/empty-module.ts",import.meta.url).pathname}},
  test:{environment:"node",include:["scripts/v21-restart.test.ts"],testTimeout:30000,maxWorkers:1},
});
