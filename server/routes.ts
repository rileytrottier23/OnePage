import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { insertCategorySchema, insertTaskSchema, insertRepeatingTaskSchema, MAX_TASK_TEXT_LENGTH, MAX_BRAIN_DUMP_LENGTH } from "@shared/schema";
import { z } from "zod";
import { ZodError } from "zod";
import { requireAuth as ensureAuth } from "./middlewares/requireAuth";
import { generateInsights } from "./ai";
import { brainDump, nextStep } from "./aiAssist";
import { takeAiUnits } from "./aiBudget";

// Function to schedule daily tasks like archiving completed tasks and processing repeating tasks
function setupScheduledTasks() {
  const checkAndRunScheduledTasks = async () => {
    try {
      console.log("Running scheduled tasks check...");
      const now = new Date();
      
      // Get all users - we'll process tasks for each user
      const allUsers = await storage.getAllUsers();
      
      // Run at 6am for task archiving and 7am for repeating task processing
      const hour = now.getHours();
      
      if (hour === 6) { 
        console.log("It's 6am - archiving completed tasks");
        for (const user of allUsers) {
          await storage.archiveCompletedTasks(user.id);
        }
      }
      
      if (hour === 7) {
        console.log("It's 7am - processing repeating tasks");
        for (const user of allUsers) {
          await storage.processRepeatingTasks(user.id);
        }
      }

      if (hour === 3) {
        console.log("It's 3am - pruning stale AI insights cache");
        const deletedCount = await storage.pruneOldInsightsCache();
        console.log(`Pruned ${deletedCount} stale insights cache row(s)`);
      }
    } catch (error) {
      console.error("Error in scheduled tasks:", error);
    }
  };
  
  // Check every hour if it's time to run scheduled tasks
  setInterval(checkAndRunScheduledTasks, 60 * 60 * 1000); // Every hour
  
  // Also run once on startup to handle any missed tasks
  checkAndRunScheduledTasks();
}

export async function registerRoutes(app: Express): Promise<Server> {
  // Set up scheduled tasks
  setupScheduledTasks();

  // Error handling middleware
  const handleError = (err: any, res: any) => {
    console.error("API Error:", err);
    if (err instanceof ZodError) {
      return res.status(400).json({ message: err.issues });
    }
    // Internal details (e.g. database errors) stay in the server log.
    return res.status(500).json({ message: "Something went wrong. Please try again" });
  };

  // Daily cap on AI insight generations per user, so one account can't run up
  // the AI bill. In memory: resets when the server restarts, which is fine
  // for a cost guard.
  const AI_INSIGHTS_DAILY_LIMIT = 10;
  const aiInsightsUsage = new Map<number, { day: string; count: number }>();
  const takeAiInsightsQuota = (userId: number): boolean => {
    const day = new Date().toISOString().slice(0, 10);
    const usage = aiInsightsUsage.get(userId);
    if (!usage || usage.day !== day) {
      aiInsightsUsage.set(userId, { day, count: 1 });
      return true;
    }
    if (usage.count >= AI_INSIGHTS_DAILY_LIMIT) return false;
    usage.count++;
    return true;
  };

  app.get("/api/user", ensureAuth, (req: any, res: any) => {
    const { password, ...userWithoutPassword } = req.user;
    res.json(userWithoutPassword);
  });

  // Categories
  app.get("/api/categories", ensureAuth, async (req: any, res: any) => {
    try {
      const userId = req.user?.id;
      const categories = await storage.getAllCategories(userId);
      res.json(categories);
    } catch (err) {
      handleError(err, res);
    }
  });

  app.post("/api/categories", ensureAuth, async (req: any, res: any) => {
    try {
      const userId = req.user?.id;
      const data = insertCategorySchema.parse({
        ...req.body,
        userId
      });
      const category = await storage.createCategory(data);
      res.status(201).json(category);
    } catch (err) {
      handleError(err, res);
    }
  });
  
  // Update a category
  app.patch("/api/categories/:id", ensureAuth, async (req: any, res: any) => {
    try {
      const userId = req.user?.id;
      const id = parseInt(req.params.id);
      const { name } = z.object({
        name: z.string().min(1)
      }).parse(req.body);
      
      // First check if this category belongs to the user
      const category = await storage.getCategory(id, userId);
      if (!category) {
        return res.status(404).json({ message: "Category not found" });
      }
      
      const updated = await storage.updateCategory(id, { name }, userId);
      if (!updated) {
        return res.status(404).json({ message: "Category not found" });
      }
      
      res.json(updated);
    } catch (err) {
      handleError(err, res);
    }
  });

  // Tasks
  app.get("/api/tasks", ensureAuth, async (req: any, res: any) => {
    try {
      const userId = req.user?.id;
      const tasks = await storage.getAllTasks(userId);
      // Filter out archived tasks
      const activeTasks = tasks.filter(task => !task.archived);
      res.json(activeTasks);
    } catch (err) {
      handleError(err, res);
    }
  });

  app.get("/api/tasks/archived", ensureAuth, async (req: any, res: any) => {
    try {
      const userId = req.user?.id;
      const tasks = await storage.getAllTasks(userId);
      // Return only archived tasks
      const archivedTasks = tasks.filter(task => task.archived);
      res.json(archivedTasks);
    } catch (err) {
      handleError(err, res);
    }
  });

  app.post("/api/tasks", ensureAuth, async (req: any, res: any) => {
    try {
      const userId = req.user?.id;
      const taskData = insertTaskSchema.parse({
        ...req.body,
        userId
      });
      
      // If task is added to Today but has a categoryId,
      // we need to get the category name for reference
      let originalCategory = null;
      if (taskData.categoryId) {
        const category = await storage.getCategory(taskData.categoryId, userId);
        if (!category) {
          return res.status(404).json({ message: "Category not found" });
        }
        if (taskData.inTodaySection) {
          originalCategory = category.name;
        }
      }
      
      // Handle indentation level for subtasks
      if (taskData.parentTaskId && taskData.indentLevel === undefined) {
        const parentTask = await storage.getTask(taskData.parentTaskId, userId);
        if (parentTask) {
          taskData.indentLevel = (parentTask.indentLevel || 0) + 1;
        } else {
          taskData.indentLevel = 0;
          taskData.parentTaskId = null;
        }
      }
      
      const task = await storage.createTask({
        ...taskData,
        originalCategory
      });
      
      res.status(201).json(task);
    } catch (err) {
      handleError(err, res);
    }
  });

  app.patch("/api/tasks/:id", ensureAuth, async (req: any, res: any) => {
    try {
      const userId = req.user?.id;
      const id = parseInt(req.params.id);
      const taskSchema = z.object({
        text: z.string().max(MAX_TASK_TEXT_LENGTH).optional(),
        completed: z.boolean().optional(),
        archived: z.boolean().optional(),
        parentTaskId: z.number().optional(),
        indentLevel: z.number().optional(),
      });
      
      // First check if this task belongs to the user
      const task = await storage.getTask(id, userId);
      if (!task) {
        return res.status(404).json({ message: "Task not found" });
      }
      
      const updates = taskSchema.parse(req.body);

      // A task can only be nested under one of the user's own tasks.
      if (updates.parentTaskId !== undefined) {
        const parent = await storage.getTask(updates.parentTaskId, userId);
        if (!parent || parent.id === id) {
          return res.status(404).json({ message: "Parent task not found" });
        }
      }
      
      // Let the storage method handle the completedAt timestamp logic
      const updated = await storage.updateTask(id, updates, userId);
      if (!updated) {
        return res.status(404).json({ message: "Task not found" });
      }
      
      res.json(updated);
    } catch (err) {
      handleError(err, res);
    }
  });

  // Route to update task indentation
  app.patch("/api/tasks/:id/indent", ensureAuth, async (req: any, res: any) => {
    try {
      const userId = req.user?.id;
      const id = parseInt(req.params.id);
      
      const { increase } = z.object({
        increase: z.boolean(),
      }).parse(req.body);
      
      const task = await storage.getTask(id, userId);
      if (!task) {
        return res.status(404).json({ message: "Task not found" });
      }
      
      // Calculate new indent level
      let newIndentLevel = task.indentLevel || 0;
      if (increase) {
        newIndentLevel += 1;
      } else {
        // Don't go below 0
        newIndentLevel = Math.max(0, newIndentLevel - 1);
      }
      
      const updated = await storage.updateTask(id, {
        indentLevel: newIndentLevel,
      }, userId);
      
      res.json(updated);
    } catch (err) {
      handleError(err, res);
    }
  });

  app.patch("/api/tasks/:id/move", ensureAuth, async (req: any, res: any) => {
    try {
      const userId = req.user?.id;
      const id = parseInt(req.params.id);
      const { moveToToday } = z.object({
        moveToToday: z.boolean(),
      }).parse(req.body);
      
      const task = await storage.getTask(id, userId);
      if (!task) {
        return res.status(404).json({ message: "Task not found" });
      }
      
      if (moveToToday) {
        // Moving to Today section
        let originalCategory = null;
        
        // Only set originalCategory if the task already has a category
        if (task.categoryId) {
          const category = await storage.getCategory(task.categoryId, userId);
          if (category) {
            originalCategory = category.name;
          }
        }
        
        const updated = await storage.updateTask(id, {
          inTodaySection: true,
          originalCategory,
        }, userId);
        
        res.json(updated);
      } else {
        // Moving back to original category
        const updated = await storage.updateTask(id, {
          inTodaySection: false,
          originalCategory: null,
        }, userId);
        
        res.json(updated);
      }
    } catch (err) {
      handleError(err, res);
    }
  });
  
  // Reorder tasks endpoint
  app.patch("/api/tasks/:id/reorder", ensureAuth, async (req: any, res: any) => {
    try {
      const userId = req.user?.id;
      const id = parseInt(req.params.id);
      
      const { targetTaskId, position } = z.object({
        targetTaskId: z.number(),
        position: z.enum(['before', 'after'])
      }).parse(req.body);
      
      // Ensure both tasks exist and belong to the user
      const sourceTask = await storage.getTask(id, userId);
      const targetTask = await storage.getTask(targetTaskId, userId);
      
      if (!sourceTask || !targetTask) {
        return res.status(404).json({ message: "Task not found" });
      }
      
      // Ensure tasks are in the same section
      const sameSection = 
        (sourceTask.inTodaySection && targetTask.inTodaySection) ||
        (!sourceTask.inTodaySection && !targetTask.inTodaySection && 
         sourceTask.categoryId === targetTask.categoryId);
      
      if (!sameSection) {
        return res.status(400).json({ 
          message: "Cannot reorder tasks between different sections" 
        });
      }
      
      // Dropping onto a task under a different parent changes nothing.
      if ((sourceTask.parentTaskId ?? null) !== (targetTask.parentTaskId ?? null)) {
        return res.json(sourceTask);
      }

      // Current order of the section, as the client shows it: position, then id.
      const sortKey = (t: { id: number; position: number | null }) => t.position ?? t.id;
      const siblings = (await storage.getAllTasks(userId))
        .filter((t) =>
          !t.archived &&
          (t.parentTaskId ?? null) === (sourceTask.parentTaskId ?? null) &&
          (sourceTask.inTodaySection
            ? t.inTodaySection
            : !t.inTodaySection && t.categoryId === sourceTask.categoryId))
        .sort((a, b) => sortKey(a) - sortKey(b) || a.id - b.id);

      const ordered = siblings.filter((t) => t.id !== id);
      const targetIndex = ordered.findIndex((t) => t.id === targetTaskId);
      if (targetIndex === -1) {
        return res.json(sourceTask);
      }
      ordered.splice(position === 'before' ? targetIndex : targetIndex + 1, 0, sourceTask);

      // Number from the lowest current key. Positions then stay at or below the
      // largest existing id, so tasks created later (no position) sort last.
      const base = Math.min(...siblings.map(sortKey));
      const updates = ordered.map((t, i) => ({ id: t.id, position: base + i }));
      await storage.setTaskPositions(updates, userId);

      const updated = { ...sourceTask, position: updates.find((u) => u.id === id)!.position };
      res.json(updated);
    } catch (err) {
      handleError(err, res);
    }
  });

  // Archive tasks endpoint
  app.post("/api/tasks/archive", ensureAuth, async (req: any, res: any) => {
    try {
      const userId = req.user?.id;
      // This will archive all completed tasks for this user
      await storage.archiveCompletedTasks(userId);
      res.json({ message: "Completed tasks archived successfully" });
    } catch (err) {
      handleError(err, res);
    }
  });
  
  // Create subtask endpoint
  app.post("/api/tasks/:id/subtask", ensureAuth, async (req: any, res: any) => {
    try {
      const userId = req.user?.id;
      const parentId = parseInt(req.params.id);
      const parentTask = await storage.getTask(parentId, userId);
      
      if (!parentTask) {
        return res.status(404).json({ message: "Parent task not found" });
      }
      
      const { text } = z.object({
        text: z.string().min(1).max(MAX_TASK_TEXT_LENGTH)
      }).parse(req.body);
      
      const indentLevel = (parentTask.indentLevel || 0) + 1;
      
      const subtask = await storage.createTask({
        text,
        categoryId: parentTask.categoryId,
        inTodaySection: parentTask.inTodaySection,
        parentTaskId: parentId,
        indentLevel,
        userId
      });
      
      res.status(201).json(subtask);
    } catch (err) {
      handleError(err, res);
    }
  });
  
  // Move task to another category endpoint
  app.patch("/api/tasks/:id/category", ensureAuth, async (req: any, res: any) => {
    try {
      const userId = req.user?.id;
      const id = parseInt(req.params.id);
      const { categoryId } = z.object({
        categoryId: z.number()
      }).parse(req.body);
      
      const task = await storage.getTask(id, userId);
      if (!task) {
        return res.status(404).json({ message: "Task not found" });
      }
      
      const category = await storage.getCategory(categoryId, userId);
      if (!category) {
        return res.status(404).json({ message: "Category not found" });
      }
      
      // Update the task with the new category
      const updated = await storage.updateTask(id, {
        categoryId,
        inTodaySection: false, // If moved to a category, it's no longer in Today
        originalCategory: null // Reset original category
      }, userId);
      
      res.json(updated);
    } catch (err) {
      handleError(err, res);
    }
  });

  // Repeating Tasks endpoints
  // Delete a task for good, along with any subtasks under it.
  app.delete("/api/tasks/:id", ensureAuth, async (req: any, res: any) => {
    try {
      const userId = req.user?.id;
      const id = parseInt(req.params.id);
      if (Number.isNaN(id)) {
        return res.status(400).json({ message: "Invalid task id" });
      }

      // First check that this task belongs to the user
      const task = await storage.getTask(id, userId);
      if (!task) {
        return res.status(404).json({ message: "Task not found" });
      }

      // Collect every subtask below it, deepest first, then the task itself
      const allTasks = await storage.getAllTasks(userId);
      const collect = (parentId: number): number[] =>
        allTasks
          .filter((t) => t.parentTaskId === parentId)
          .flatMap((child) => [...collect(child.id), child.id]);
      for (const taskId of [...collect(id), id]) {
        await storage.deleteTask(taskId, userId);
      }

      res.json({ message: "Task deleted" });
    } catch (err) {
      handleError(err, res);
    }
  });

  app.get("/api/repeating-tasks", ensureAuth, async (req: any, res: any) => {
    try {
      const userId = req.user?.id;
      const repeatingTasks = await storage.getAllRepeatingTasks(userId);
      res.json(repeatingTasks);
    } catch (err) {
      handleError(err, res);
    }
  });

  app.post("/api/repeating-tasks", ensureAuth, async (req: any, res: any) => {
    try {
      const userId = req.user?.id;
      const data = insertRepeatingTaskSchema.parse({
        ...req.body,
        userId
      });

      if (data.targetCategoryId) {
        const category = await storage.getCategory(data.targetCategoryId, userId);
        if (!category) {
          return res.status(404).json({ message: "Category not found" });
        }
      }
      
      const repeatingTask = await storage.createRepeatingTask(data);
      res.status(201).json(repeatingTask);
    } catch (err) {
      handleError(err, res);
    }
  });

  app.patch("/api/repeating-tasks/:id", ensureAuth, async (req: any, res: any) => {
    try {
      const userId = req.user?.id;
      const id = parseInt(req.params.id);
      
      const repeatingTaskSchema = z.object({
        taskText: z.string().max(MAX_TASK_TEXT_LENGTH).optional(),
        repeatType: z.enum(['daily', 'weekly', 'monthly', 'quarterly']).optional(),
        targetCategoryId: z.number().optional(),
        active: z.boolean().optional(),
      });
      
      // First check if this repeating task belongs to the user
      const repeatingTask = await storage.getRepeatingTask(id, userId);
      if (!repeatingTask) {
        return res.status(404).json({ message: "Repeating task not found" });
      }
      
      const updates = repeatingTaskSchema.parse(req.body);
      if (updates.targetCategoryId !== undefined) {
        const category = await storage.getCategory(updates.targetCategoryId, userId);
        if (!category) {
          return res.status(404).json({ message: "Category not found" });
        }
      }
      const updated = await storage.updateRepeatingTask(id, updates, userId);
      
      if (!updated) {
        return res.status(404).json({ message: "Repeating task not found" });
      }
      
      res.json(updated);
    } catch (err) {
      handleError(err, res);
    }
  });

  app.delete("/api/repeating-tasks/:id", ensureAuth, async (req: any, res: any) => {
    try {
      const userId = req.user?.id;
      const id = parseInt(req.params.id);
      
      // Check if task exists and belongs to user
      const repeatingTask = await storage.getRepeatingTask(id, userId);
      if (!repeatingTask) {
        return res.status(404).json({ message: "Repeating task not found" });
      }
      
      const success = await storage.deleteRepeatingTask(id, userId);
      if (success) {
        res.json({ message: "Repeating task deleted successfully" });
      } else {
        res.status(500).json({ message: "Failed to delete repeating task" });
      }
    } catch (err) {
      handleError(err, res);
    }
  });

  // Process repeating tasks - typically called on login or at regular intervals
  app.post("/api/repeating-tasks/process", ensureAuth, async (req: any, res: any) => {
    try {
      const userId = req.user?.id;
      await storage.processRepeatingTasks(userId);
      res.json({ message: "Repeating tasks processed successfully" });
    } catch (err) {
      handleError(err, res);
    }
  });

  // AI Insights cache endpoint
  app.get("/api/insights/cached", ensureAuth, async (req: any, res: any) => {
    try {
      const userId = req.user?.id;
      const { month, year } = z.object({
        month: z.coerce.number().min(0).max(11),
        year: z.coerce.number().min(2000).max(2100)
      }).parse(req.query);

      const cached = await storage.getInsightsCache(userId, month, year);
      if (cached) {
        res.json({ insights: cached.insights, generatedAt: cached.generatedAt });
      } else {
        res.json({ insights: null, generatedAt: null });
      }
    } catch (err) {
      handleError(err, res);
    }
  });

  // Delete AI Insights cache endpoint
  app.delete("/api/insights/cached", ensureAuth, async (req: any, res: any) => {
    try {
      const userId = req.user?.id;
      const { month, year } = z.object({
        month: z.coerce.number().min(0).max(11),
        year: z.coerce.number().min(2000).max(2100)
      }).parse(req.query);

      await storage.deleteInsightsCache(userId, month, year);
      res.json({ message: "Cache cleared successfully" });
    } catch (err) {
      handleError(err, res);
    }
  });

  // AI Insights API endpoint
  app.post("/api/insights/generate", ensureAuth, async (req: any, res: any) => {
    try {
      const userId = req.user?.id;
      
      // Validate the request data
      const { month, year } = z.object({
        month: z.number().min(0).max(11),
        year: z.number().min(2000).max(2100)
      }).parse(req.body);

      if (!takeAiInsightsQuota(userId)) {
        return res.status(429).json({
          message: `AI_RATE_LIMITED: You've reached today's limit of ${AI_INSIGHTS_DAILY_LIMIT} insight reports. Your saved insights are still available, and you can generate new ones tomorrow.`,
        });
      }
      
      // Get all tasks for the user
      const allTasks = await storage.getAllTasks(userId);
      
      // Get category names for each task
      const tasksWithCategoryNames = await Promise.all(
        allTasks.map(async (task) => {
          let categoryName = null;
          if (task.categoryId) {
            const category = await storage.getCategory(task.categoryId, userId);
            categoryName = category?.name || null;
          }
          return {
            ...task,
            categoryName
          };
        })
      );
      
      // Filter tasks for the specified month and year
      const startDate = new Date(year, month, 1);
      const endDate = new Date(year, month + 1, 0); // Last day of month
      
      // Filter completed tasks in the specified time range
      const completedTasks = tasksWithCategoryNames.filter(task => {
        if (!task.completed || !task.completedAt) return false;
        
        const completedAt = new Date(task.completedAt);
        return (
          completedAt >= startDate && 
          completedAt <= endDate
        );
      });
      
      // Filter pending tasks (not completed and created before the end of the month)
      const pendingTasks = tasksWithCategoryNames.filter(task => {
        if (task.completed || task.archived) return false;
        
        const createdAt = new Date(task.createdAt);
        return createdAt <= endDate;
      });
      
      // Generate insights with Claude
      const insights = await generateInsights(
        completedTasks,
        pendingTasks,
        month,
        year
      );
      
      // Save to cache for this user/month/year
      await storage.setInsightsCache(userId, month, year, insights);
      const cached = await storage.getInsightsCache(userId, month, year);
      
      res.json({ insights, generatedAt: cached?.generatedAt ?? new Date() });
    } catch (err: any) {
      if (err instanceof ZodError) {
        return res.status(400).json({ message: err.issues });
      }
      const msg: string = err?.message ?? "Internal server error";
      if (msg.startsWith("AI_KEY_MISSING:") || msg.startsWith("AI_SERVICE_DOWN:")) {
        return res.status(503).json({ message: msg });
      }
      if (msg.startsWith("AI_KEY_INVALID:")) {
        return res.status(401).json({ message: msg });
      }
      if (msg.startsWith("AI_RATE_LIMITED:") || msg.startsWith("AI_QUOTA_EXCEEDED:")) {
        return res.status(429).json({ message: msg });
      }
      console.error("API Error:", err);
      if (msg.startsWith("AI_ERROR:")) {
        return res.status(500).json({ message: msg });
      }
      return res.status(500).json({ message: "Something went wrong. Please try again" });
    }
  });


  // Small AI actions (brain dump, next step). Each costs units from the daily
  // AI budget; units are taken before the Claude call, so a failed call still counts.
  const sendAiError = (res: any, err: any) => {
    if (err instanceof ZodError) {
      return res.status(400).json({ message: err.issues });
    }
    const msg: string = err?.message ?? "";
    if (msg.startsWith("AI_KEY_MISSING:") || msg.startsWith("AI_SERVICE_DOWN:")) {
      return res.status(503).json({ message: msg });
    }
    if (msg.startsWith("AI_KEY_INVALID:")) {
      return res.status(401).json({ message: msg });
    }
    if (msg.startsWith("AI_RATE_LIMITED:") || msg.startsWith("AI_QUOTA_EXCEEDED:")) {
      return res.status(429).json({ message: msg });
    }
    console.error("API Error:", err);
    if (msg.startsWith("AI_ERROR:")) {
      return res.status(500).json({ message: msg });
    }
    return res.status(500).json({ message: "Something went wrong. Please try again" });
  };

  const budgetExceeded = (res: any) =>
    res.status(429).json({
      message: "AI_QUOTA_EXCEEDED: You've used today's AI actions. They reset tomorrow, and everything else still works.",
    });

  const brainDumpSchema = z.object({ text: z.string().trim().min(1).max(MAX_BRAIN_DUMP_LENGTH) });
  const nextStepSchema = z.object({ taskId: z.coerce.number().int().positive() });

  app.post("/api/ai/brain-dump", ensureAuth, async (req: any, res: any) => {
    try {
      const userId = req.user.id;
      const { text } = brainDumpSchema.parse(req.body);
      const categories = await storage.getAllCategories(userId);
      const budget = await takeAiUnits(userId, "small");
      if (!budget.ok) return budgetExceeded(res);

      const proposed = await brainDump(text, categories.map((c) => c.name));
      const idByName = new Map(categories.map((c) => [c.name, c.id]));
      res.json({
        tasks: proposed.map((t) => ({
          text: t.text,
          categoryId: t.category === null ? null : idByName.get(t.category) ?? null,
          today: t.today,
        })),
        remaining: budget.remaining,
      });
    } catch (err: any) {
      sendAiError(res, err);
    }
  });

  app.post("/api/ai/next-step", ensureAuth, async (req: any, res: any) => {
    try {
      const userId = req.user.id;
      const { taskId } = nextStepSchema.parse(req.body);
      const task = await storage.getTask(taskId, userId);
      if (!task) return res.status(404).json({ message: "Task not found" });
      const budget = await takeAiUnits(userId, "small");
      if (!budget.ok) return budgetExceeded(res);

      const text = await nextStep(task.text);
      res.json({ taskId, oldText: task.text, text, remaining: budget.remaining });
    } catch (err: any) {
      sendAiError(res, err);
    }
  });

  const httpServer = createServer(app);

  return httpServer;
}
