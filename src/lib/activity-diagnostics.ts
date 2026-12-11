export type OutputValidationSummary = {
  valid?: boolean;
  reason?: string;
  responseType?: string;
  responseKeys: string[];
  cleanedLength?: number;
  extractedLength?: number;
  choiceCount?: number;
  choiceKeys: string[];
  finishReason?: string;
  messageType?: string;
  messageKeys: string[];
  deltaKeys: string[];
  contentType?: string;
  contentLength?: number;
  contentBlockCount?: number;
  contentBlockTypes: string[];
};

function safeString(value: unknown): string | undefined {
  return typeof value === "string" && value.length <= 160 ? value : undefined;
}

function safeNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined;
}

function safeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.length <= 80).slice(0, 30);
}

/** Extracts structural metadata only; never returns generated text, prompts, or secrets. */
export function getOutputValidationSummary(value: unknown): OutputValidationSummary | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const data = value as Record<string, unknown>;
  return {
    valid: typeof data.valid === "boolean" ? data.valid : undefined,
    reason: safeString(data.reason),
    responseType: safeString(data.responseType),
    responseKeys: safeStringArray(data.responseKeys),
    cleanedLength: safeNumber(data.cleanedLength),
    extractedLength: safeNumber(data.extractedLength),
    choiceCount: safeNumber(data.choiceCount),
    choiceKeys: safeStringArray(data.choiceKeys),
    finishReason: safeString(data.finishReason),
    messageType: safeString(data.messageType),
    messageKeys: safeStringArray(data.messageKeys),
    deltaKeys: safeStringArray(data.deltaKeys),
    contentType: safeString(data.contentType),
    contentLength: safeNumber(data.contentLength),
    contentBlockCount: safeNumber(data.contentBlockCount),
    contentBlockTypes: safeStringArray(data.contentBlockTypes),
  };
}
