import {defineConfig} from "vitest/config";
export default defineConfig({resolve:{tsconfigPaths:true},test:{environment:"node",include:["worker/tailoring-ai.test.ts","worker/space-geometry.test.ts","worker/rpc.test.ts"],maxWorkers:1}});
