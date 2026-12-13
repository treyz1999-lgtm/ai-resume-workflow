"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { action } from "@/lib/action";
import { saveKnowledgeDetail, saveWorkflowPreferences } from "@/lib/knowledge";
import { discoveryPreferencesSchema, knowledgeDetailSchema, tailoringPreferencesSchema } from "@/lib/knowledge-contracts";
import { saveProjectEngineeringContext } from "@/lib/project-engineering";
import { projectEngineeringContextSchema } from "@/lib/project-engineering-contracts";
import { generateProjectMatrix } from "@/lib/project-matrix";
import { loadPreparationStatus } from "@/lib/evidence-packets/preparation-status";
import { retryPreparation } from "@/lib/evidence-packets/preparation";

export const retryEvidencePreparation = action(z.object({}).strict(), async () => {
  const status = await loadPreparationStatus();
  for (const id of status?.retryIds ?? []) await retryPreparation(id);
  revalidatePath("/knowledge");
  return null;
});

export const buildProjectMatrix = action(z.object({}).strict(), async () => {
  await generateProjectMatrix();
  revalidatePath("/knowledge");
  return null;
});

export const saveEngineeringContext = action(projectEngineeringContextSchema, async input => {
  await saveProjectEngineeringContext(input);
  revalidatePath("/knowledge");
  return null;
});

export const saveDetail = action(knowledgeDetailSchema, async input => {
  await saveKnowledgeDetail(input);
  revalidatePath("/knowledge");
  return null;
});

export const savePreferences = action(z.object({ discovery: discoveryPreferencesSchema, tailoring: tailoringPreferencesSchema }), async input => {
  await saveWorkflowPreferences(input);
  revalidatePath("/knowledge");
  return null;
});
