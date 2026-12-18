import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import supertest from "supertest";

const { mockStorage } = vi.hoisted(() => ({
  mockStorage: {
    getTask: vi.fn(),
    getAllTasks: vi.fn(),
    setTaskPositions: vi.fn(),
    archiveCompletedTasks: vi.fn(),
    processRepeatingTasks: vi.fn(),
    pruneOldInsightsCache: vi.fn(),
    getAllUsers: vi.fn(),
  },
}));

vi.mock("./ai.js", () => ({ generateInsights: vi.fn() }));
vi.mock("./storage.js", () => ({ storage: mockStorage }));
vi.mock("./middlewares/requireAuth.js", () => ({
  requireAuth: (req: any, _res: any, next: any) => {
    req.user = { id: 1, username: "testuser" };
    next();
  },
}));

import { registerRoutes } from "./routes.js";

function task(id: number, extra: Record<string, unknown> = {}) {
  return {
    id,
    text: `task ${id}`,
    completed: false,
    categoryId: 5,
    inTodaySection: false,
    archived: false,
    parentTaskId: null,
    position: null,
    userId: 1,
    ...extra,
  };
}

async function makeApp() {
  const app = express();
  app.use(express.json());
  await registerRoutes(app);
  return app;
}

describe("PATCH /api/tasks/:id/reorder", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStorage.getAllUsers.mockResolvedValue([]);
    mockStorage.setTaskPositions.mockResolvedValue(undefined);
  });

  it("moves a task before its target and saves the new order", async () => {
    const tasks = [task(10), task(11), task(12), task(13)];
    mockStorage.getAllTasks.mockResolvedValue(tasks);
    mockStorage.getTask.mockImplementation(async (id: number) => tasks.find((t) => t.id === id));

    const app = await makeApp();
    const res = await supertest(app)
      .patch("/api/tasks/13/reorder")
      .send({ targetTaskId: 11, position: "before" });

    expect(res.status).toBe(200);
    // Order 10, 13, 11, 12, numbered from the lowest existing sort key.
    expect(mockStorage.setTaskPositions).toHaveBeenCalledWith(
      [
        { id: 10, position: 10 },
        { id: 13, position: 11 },
        { id: 11, position: 12 },
        { id: 12, position: 13 },
      ],
      1,
    );
  });

  it("moves a task after its target, using saved positions as the current order", async () => {
    // Saved order is 12, 10, 11.
    const tasks = [task(10, { position: 11 }), task(11, { position: 12 }), task(12, { position: 10 })];
    mockStorage.getAllTasks.mockResolvedValue(tasks);
    mockStorage.getTask.mockImplementation(async (id: number) => tasks.find((t) => t.id === id));

    const app = await makeApp();
    const res = await supertest(app)
      .patch("/api/tasks/12/reorder")
      .send({ targetTaskId: 10, position: "after" });

    expect(res.status).toBe(200);
    expect(mockStorage.setTaskPositions).toHaveBeenCalledWith(
      [
        { id: 10, position: 10 },
        { id: 12, position: 11 },
        { id: 11, position: 12 },
      ],
      1,
    );
  });

  it("moves a task to the very end, with some tasks saved and some not", async () => {
    // Saved order: 11 (pos 9), 10 (no pos, key 10), 12 (no pos, key 12).
    const tasks = [task(10), task(11, { position: 9 }), task(12)];
    mockStorage.getAllTasks.mockResolvedValue(tasks);
    mockStorage.getTask.mockImplementation(async (id: number) => tasks.find((t) => t.id === id));

    const app = await makeApp();
    const res = await supertest(app)
      .patch("/api/tasks/11/reorder")
      .send({ targetTaskId: 12, position: "after" });

    expect(res.status).toBe(200);
    expect(mockStorage.setTaskPositions).toHaveBeenCalledWith(
      [
        { id: 10, position: 9 },
        { id: 12, position: 10 },
        { id: 11, position: 11 },
      ],
      1,
    );
  });

  it("only renumbers tasks in the same section and under the same parent", async () => {
    const tasks = [
      task(10),
      task(11),
      task(12, { categoryId: 6 }),
      task(13, { inTodaySection: true }),
      task(14, { parentTaskId: 10 }),
      task(15, { archived: true }),
    ];
    mockStorage.getAllTasks.mockResolvedValue(tasks);
    mockStorage.getTask.mockImplementation(async (id: number) => tasks.find((t) => t.id === id));

    const app = await makeApp();
    const res = await supertest(app)
      .patch("/api/tasks/11/reorder")
      .send({ targetTaskId: 10, position: "before" });

    expect(res.status).toBe(200);
    expect(mockStorage.setTaskPositions).toHaveBeenCalledWith(
      [
        { id: 11, position: 10 },
        { id: 10, position: 11 },
      ],
      1,
    );
  });

  it("reads and writes only the signed-in user's tasks", async () => {
    const tasks = [task(10), task(11)];
    mockStorage.getAllTasks.mockResolvedValue(tasks);
    mockStorage.getTask.mockImplementation(async (id: number) => tasks.find((t) => t.id === id));

    const app = await makeApp();
    await supertest(app).patch("/api/tasks/11/reorder").send({ targetTaskId: 10, position: "before" });

    expect(mockStorage.getTask).toHaveBeenCalledWith(11, 1);
    expect(mockStorage.getTask).toHaveBeenCalledWith(10, 1);
    expect(mockStorage.getAllTasks).toHaveBeenCalledWith(1);
    expect(mockStorage.setTaskPositions.mock.calls[0][1]).toBe(1);
  });

  it("refuses to reorder across sections", async () => {
    const tasks = [task(10), task(11, { inTodaySection: true })];
    mockStorage.getAllTasks.mockResolvedValue(tasks);
    mockStorage.getTask.mockImplementation(async (id: number) => tasks.find((t) => t.id === id));

    const app = await makeApp();
    const res = await supertest(app)
      .patch("/api/tasks/11/reorder")
      .send({ targetTaskId: 10, position: "before" });

    expect(res.status).toBe(400);
    expect(mockStorage.setTaskPositions).not.toHaveBeenCalled();
  });

  it("returns 404 when either task is missing or not the user's", async () => {
    mockStorage.getTask.mockResolvedValue(undefined);

    const app = await makeApp();
    const res = await supertest(app)
      .patch("/api/tasks/11/reorder")
      .send({ targetTaskId: 10, position: "before" });

    expect(res.status).toBe(404);
    expect(mockStorage.setTaskPositions).not.toHaveBeenCalled();
  });
});
