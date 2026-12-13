export type TokenConsumption = { inputTokens: number; outputTokens: number; cachedInputTokens: number; reasoningOutputTokens: number; totalTokens: number };
export type TaskMetric = { task: string; startedAt: string; elapsedMs: number; provider: string; model: string; outcome: "completed" | "failed"; tokens: TokenConsumption | null; agent?: {role:string;threadId:string;turnId?:string;resumed:boolean} };
export type MetricRecorder = (metric: TaskMetric) => Promise<void>;
export function tokenConsumption(value: unknown): TokenConsumption | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const keys = ["inputTokens", "outputTokens", "cachedInputTokens", "reasoningOutputTokens", "totalTokens"] as const;
  if (keys.some(key => !Number.isSafeInteger(row[key]) || (row[key] as number) < 0)) return null;
  return Object.fromEntries(keys.map(key => [key, row[key]])) as TokenConsumption;
}
