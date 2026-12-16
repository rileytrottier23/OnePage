import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import supertest from "supertest";

const { mockStorage, mockAssist, mockTakeAiUnits } = vi.hoisted(() => ({
  mockStorage: {
    getTask: vi.fn(),
    getAllCategories: vi.fn(),
    archiveCompletedTasks: vi.fn(),
    processRepeatingTasks: vi.fn(),
    pruneOldInsightsCache: vi.fn(),
    getAllUsers: vi.fn(),
  },
  mockAssist: { brainDump: vi.fn(), nextStep: vi.fn() },
  mockTakeAiUnits: vi.fn(),
}));

vi.mock("./ai.js", () => ({ generateInsights: vi.fn() }));
vi.mock("./aiAssist.js", () => mockAssist);
vi.mock("./aiBudget.js", () => ({ takeAiUnits: mockTakeAiUnits }));
vi.mock("./storage.js", () => ({ storage: mockStorage }));
vi.mock("./middlewares/requireAuth.js", () => ({
  requireAuth: (req: any, _res: any, next: any) => {
    req.user = { id: 1, username: "testuser" };
    next();
  },
}));

import { registerRoutes } from "./routes.js";

async function makeApp() {
  const app = express();
  app.use(express.json());
  await registerRoutes(app);
  return app;
}

describe("AI assist routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStorage.getAllUsers.mockResolvedValue([]);
    mockTakeAiUnits.mockResolvedValue({ ok: true, remaining: 24 });
    mockStorage.getAllCategories.mockResolvedValue([
      { id: 5, name: "Work", userId: 1 },
      { id: 6, name: "Personal", userId: 1 },
    ]);
  });

  it("turns a brain dump into proposed tasks without saving them", async () => {
    mockAssist.brainDump.mockResolvedValue([
      { text: "Call the dentist", category: "Personal", today: true },
      { text: "Read a book", category: null, today: false },
    ]);
    const app = await makeApp();
    const res = await supertest(app).post("/api/ai/brain-dump").send({ text: "dentist, read" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      tasks: [
        { text: "Call the dentist", categoryId: 6, today: true },
        { text: "Read a book", categoryId: null, today: false },
      ],
      remaining: 24,
    });
    expect(mockStorage.getAllCategories).toHaveBeenCalledWith(1);
    expect(mockAssist.brainDump).toHaveBeenCalledWith("dentist, read", ["Work", "Personal"]);
    expect(mockTakeAiUnits).toHaveBeenCalledWith(1, "small");
  });

  it("rejects an empty or very long brain dump before spending budget", async () => {
    const app = await makeApp();
    expect((await supertest(app).post("/api/ai/brain-dump").send({ text: "" })).status).toBe(400);
    expect((await supertest(app).post("/api/ai/brain-dump").send({ text: "x".repeat(5001) })).status).toBe(400);
    expect(mockTakeAiUnits).not.toHaveBeenCalled();
  });

  it("returns 429 once the daily budget is used up", async () => {
    mockTakeAiUnits.mockResolvedValue({ ok: false, remaining: 0 });
    const app = await makeApp();
    const res = await supertest(app).post("/api/ai/brain-dump").send({ text: "stuff" });
    expect(res.status).toBe(429);
    expect(res.body.message).toMatch(/^AI_QUOTA_EXCEEDED:/);
    expect(mockAssist.brainDump).not.toHaveBeenCalled();
  });

  it("suggests a next step for the user's own task", async () => {
    mockStorage.getTask.mockResolvedValue({ id: 9, text: "plan offsite", userId: 1 });
    mockAssist.nextStep.mockResolvedValue("Email Sam for venue options");
    const app = await makeApp();
    const res = await supertest(app).post("/api/ai/next-step").send({ taskId: 9 });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ taskId: 9, oldText: "plan offsite", text: "Email Sam for venue options", remaining: 24 });
    expect(mockStorage.getTask).toHaveBeenCalledWith(9, 1);
  });

  it("returns 404 for a task that isn't the user's, without spending budget", async () => {
    mockStorage.getTask.mockResolvedValue(undefined);
    const app = await makeApp();
    const res = await supertest(app).post("/api/ai/next-step").send({ taskId: 9 });
    expect(res.status).toBe(404);
    expect(mockTakeAiUnits).not.toHaveBeenCalled();
  });

  it("passes AI errors through with the right status", async () => {
    mockAssist.brainDump.mockRejectedValue(new Error("AI_SERVICE_DOWN: down"));
    const app = await makeApp();
    const res = await supertest(app).post("/api/ai/brain-dump").send({ text: "stuff" });
    expect(res.status).toBe(503);
  });
});
