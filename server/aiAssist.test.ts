import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const { mockParse } = vi.hoisted(() => ({ mockParse: vi.fn() }));

vi.mock("@anthropic-ai/sdk", () => ({
  default: class Anthropic {
    messages = { parse: mockParse, create: vi.fn() };
  },
}));

import { brainDump, nextStep, AI_ASSIST_MODEL, MAX_BRAIN_DUMP_TASKS } from "./aiAssist.js";
import { MAX_TASK_TEXT_LENGTH } from "@shared/schema";

const ok = (parsed: unknown) => ({ stop_reason: "end_turn", parsed_output: parsed, content: [] });

describe("AI assist", () => {
  const originalKey = process.env.ANTHROPIC_API_KEY;

  beforeEach(() => {
    mockParse.mockReset();
    process.env.ANTHROPIC_API_KEY = "test-key";
  });

  afterEach(() => {
    if (originalKey === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = originalKey;
  });

  it("uses Claude Haiku 5.5 with a structured output format", async () => {
    mockParse.mockResolvedValueOnce(ok({ tasks: [{ text: "Call the dentist", category: "Personal", today: true }] }));
    await brainDump("call dentist tomorrow", ["Work", "Personal"]);
    const params = mockParse.mock.calls[0][0];
    expect(AI_ASSIST_MODEL).toBe("claude-haiku-5-5");
    expect(params.model).toBe("claude-haiku-5-5");
    expect(params.output_config.format).toBeDefined();
    expect(JSON.stringify(params.messages)).toContain("call dentist tomorrow");
    expect(JSON.stringify(params.messages)).toContain("Personal");
  });

  it("splits a brain dump into tasks, dropping blanks and unknown categories", async () => {
    mockParse.mockResolvedValueOnce(ok({
      tasks: [
        { text: "  Call the dentist ", category: "Personal", today: true },
        { text: "   ", category: null, today: false },
        { text: "Send the deck", category: "Made up", today: false },
      ],
    }));
    const tasks = await brainDump("stuff", ["Work", "Personal"]);
    expect(tasks).toEqual([
      { text: "Call the dentist", category: "Personal", today: true },
      { text: "Send the deck", category: null, today: false },
    ]);
  });

  it("caps the number of tasks and their length", async () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ text: `t${i} ` + "x".repeat(2000), category: null, today: false }));
    mockParse.mockResolvedValueOnce(ok({ tasks: many }));
    const tasks = await brainDump("lots", []);
    expect(tasks).toHaveLength(MAX_BRAIN_DUMP_TASKS);
    expect(tasks[0].text.length).toBeLessThanOrEqual(MAX_TASK_TEXT_LENGTH);
  });

  it("rewrites a task as its next step", async () => {
    mockParse.mockResolvedValueOnce(ok({ text: "Email Sam to ask for the venue list" }));
    expect(await nextStep("plan offsite")).toBe("Email Sam to ask for the venue list");
    expect(JSON.stringify(mockParse.mock.calls[0][0].messages)).toContain("plan offsite");
  });

  it("treats a refusal or unparsed reply as an AI error", async () => {
    mockParse.mockResolvedValueOnce({ stop_reason: "refusal", parsed_output: null, content: [] });
    await expect(nextStep("x")).rejects.toThrow(/^AI_ERROR:/);
    mockParse.mockResolvedValueOnce({ stop_reason: "end_turn", parsed_output: null, content: [] });
    await expect(brainDump("x", [])).rejects.toThrow(/^AI_ERROR:/);
  });

  it("maps API failures to the app's AI error codes", async () => {
    mockParse.mockRejectedValueOnce(Object.assign(new Error("rate"), { status: 429 }));
    await expect(nextStep("x")).rejects.toThrow(/^AI_RATE_LIMITED:/);
    mockParse.mockRejectedValueOnce(Object.assign(new Error("bad key"), { status: 401 }));
    await expect(nextStep("x")).rejects.toThrow(/^AI_KEY_INVALID:/);
    mockParse.mockRejectedValueOnce(Object.assign(new Error("down"), { status: 529 }));
    await expect(nextStep("x")).rejects.toThrow(/^AI_SERVICE_DOWN:/);
  });

  it("fails fast without an API key", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    await expect(brainDump("x", [])).rejects.toThrow(/^AI_KEY_MISSING:/);
    expect(mockParse).not.toHaveBeenCalled();
  });
});
