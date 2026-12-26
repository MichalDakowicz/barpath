import { createLlmClient } from "@barpath/core";
import { supabase } from "./supabase";

const client = createLlmClient(supabase);

export { LlmCallError } from "@barpath/core";
export const listLlmKeys = client.list;
export const saveLlmKey = client.save;
export const testLlmKey = client.test;
export const removeLlmKey = client.remove;
export const claudeUsage = client.usage;
export const setClaudeLimit = client.setLimit;
export const llmModels = client.models;
export const setLlmModel = client.setModel;
