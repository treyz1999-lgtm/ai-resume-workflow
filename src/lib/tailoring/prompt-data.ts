type Path = (string | number)[];
type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type PromptData = {
  format: "v6-lossless-references@1";
  data: Json;
  duplicateTextReferences: { path: Path; sameTextAs: Path }[];
};

/** Compact identical long passages within ONE request. All original evidence
 * remains in that request; this never relies on a model remembering old turns. */
export function encodePromptData(value: unknown): PromptData {
  const normalized = JSON.parse(JSON.stringify(value)) as Json;
  const seen = new Map<string, Path>();
  const duplicateTextReferences: PromptData["duplicateTextReferences"] = [];
  const visit = (item: Json, path: Path): Json => {
    if (typeof item === "string" && item.length >= 512) {
      const first = seen.get(item);
      if (first) {
        duplicateTextReferences.push({ path, sameTextAs: first });
        return null;
      }
      seen.set(item, path);
    }
    if (Array.isArray(item)) return item.map((child, index) => visit(child, [...path, index]));
    if (item !== null && typeof item === "object") return Object.fromEntries(Object.entries(item).map(([key, child]) => [key, visit(child, [...path, key])]));
    return item;
  };
  return { format: "v6-lossless-references@1", data: visit(normalized, []), duplicateTextReferences };
}

/** Deterministic round-trip verifier; paths use own properties, never eval. */
export function decodePromptData(envelope: PromptData): Json {
  const data = JSON.parse(JSON.stringify(envelope.data)) as Json;
  const at = (path: Path): Json => path.reduce<Json>((item, key) => {
    if (item === null || typeof item !== "object" || !Object.hasOwn(item, key)) throw new Error("Invalid prompt reference path.");
    return (item as Record<string | number, Json>)[key];
  }, data);
  for (const reference of envelope.duplicateTextReferences) {
    const text = at(reference.sameTextAs);
    if (typeof text !== "string" || !reference.path.length || at(reference.path) !== null) throw new Error("Invalid prompt text reference.");
    const parent = at(reference.path.slice(0, -1));
    if (parent === null || typeof parent !== "object") throw new Error("Invalid prompt reference parent.");
    // Define an own property even for a literal '__proto__' input key.
    Object.defineProperty(parent, reference.path.at(-1)!, {value:text, enumerable:true, configurable:true, writable:true});
  }
  return data;
}

export const PROMPT_REFERENCE_INSTRUCTIONS = "The JSON below uses v6-lossless-references@1. Read data as the complete task input. Each duplicateTextReferences entry means the null at path contains exactly the same text as the string at sameTextAs (arrays are zero-indexed). Resolve every such reference before interpreting sources, quotations, drafts or instructions. These nulls are repeated text, not missing or unavailable evidence. Every distinct original passage is included verbatim in this same request; no source was summarized or omitted.";
