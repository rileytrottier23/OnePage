import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import supertest from "supertest";
import { MAX_TASK_TEXT_LENGTH } from "@shared/schema";

const { mockStorage } = vi.hoisted(() => ({
  mockStorage: {
    getTask: vi.fn(),
    updateTask: vi.fn(),
    createTask: vi.fn(),
    getRepeatingTask: vi.fn(),
    updateRepeatingTask: vi.fn(),
    getAllUsers: vi.fn(),
    archiveCompletedTasks: vi.fn(),
    processRepeatingTasks: vi.fn(),
  },
}));

vi.mock("./storage.js", () => ({ storage: mockStorage }));

vi.mock("./middlewares/requireAuth.js", () => ({
  requireAuth: (req: any, _res: any, next: any) => {
    req.user = { id: 1, username: "testuser" };
    next();
  },
}));

import { registerRoutes } from "./routes.js";

const atLimit = "a".repeat(MAX_TASK_TEXT_LENGTH);
const overLimit = "a".repeat(MAX_TASK_TEXT_LENGTH + 1);

// Editing a task, adding a subtask and editing a repeating task use the same
// length limit as creating a task.
describe("task text length limit on edits", () => {
  let app: express.Express;

  beforeEach(async () => {
    Object.values(mockStorage).forEach((fn) => fn.mockReset());
    mockStorage.getAllUsers.mockResolvedValue([]);
    mockStorage.getTask.mockResolvedValue({ id: 1, userId: 1, indentLevel: 0, categoryId: null, inTodaySection: false });
    mockStorage.updateTask.mockResolvedValue({ id: 1 });
    mockStorage.createTask.mockResolvedValue({ id: 2 });
    mockStorage.getRepeatingTask.mockResolvedValue({ id: 1, userId: 1 });
    mockStorage.updateRepeatingTask.mockResolvedValue({ id: 1 });
    vi.spyOn(console, "error").mockImplementation(() => {});
    app = express();
    app.use(express.json());
    await registerRoutes(app);
  });

  it("PATCH /api/tasks/:id accepts text at the limit and rejects longer", async () => {
    expect((await supertest(app).patch("/api/tasks/1").send({ text: atLimit })).status).toBe(200);
    expect((await supertest(app).patch("/api/tasks/1").send({ text: overLimit })).status).toBe(400);
    expect(mockStorage.updateTask).toHaveBeenCalledTimes(1);
  });

  it("POST /api/tasks/:id/subtask accepts text at the limit and rejects longer", async () => {
    expect((await supertest(app).post("/api/tasks/1/subtask").send({ text: atLimit })).status).toBe(201);
    expect((await supertest(app).post("/api/tasks/1/subtask").send({ text: overLimit })).status).toBe(400);
    expect(mockStorage.createTask).toHaveBeenCalledTimes(1);
  });

  it("PATCH /api/repeating-tasks/:id accepts text at the limit and rejects longer", async () => {
    expect((await supertest(app).patch("/api/repeating-tasks/1").send({ taskText: atLimit })).status).toBe(200);
    expect((await supertest(app).patch("/api/repeating-tasks/1").send({ taskText: overLimit })).status).toBe(400);
    expect(mockStorage.updateRepeatingTask).toHaveBeenCalledTimes(1);
  });
});
