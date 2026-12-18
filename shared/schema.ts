import { pgTable, text, serial, integer, boolean, timestamp, time, unique } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

// Category Schema
export const categories = pgTable("categories", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  userId: integer("user_id").references(() => users.id),
});

export const insertCategorySchema = createInsertSchema(categories).pick({
  name: true,
  userId: true,
});

export type InsertCategory = z.infer<typeof insertCategorySchema>;
export type Category = typeof categories.$inferSelect;

// Task Schema
export const tasks = pgTable("tasks", {
  id: serial("id").primaryKey(),
  text: text("text").notNull(),
  completed: boolean("completed").notNull().default(false),
  categoryId: integer("category_id").references(() => categories.id),
  inTodaySection: boolean("in_today_section").notNull().default(false),
  originalCategory: text("original_category"),
  archived: boolean("archived").notNull().default(false),
  completedAt: timestamp("completed_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  parentTaskId: integer("parent_task_id"),
  indentLevel: integer("indent_level").notNull().default(0),
  userId: integer("user_id").references(() => users.id),
  // Saved order inside a section. Null until the user reorders that section;
  // tasks sort by position, falling back to id.
  position: integer("position"),
});

// Longest task text accepted. Every task goes into the AI insights prompt, so
// this also bounds what one report can cost.
export const MAX_TASK_TEXT_LENGTH = 1000;
// Longest brain dump the AI tray accepts (client and server).
export const MAX_BRAIN_DUMP_LENGTH = 5000;

export const insertTaskSchema = createInsertSchema(tasks, {
  text: (schema) => schema.max(MAX_TASK_TEXT_LENGTH),
}).pick({
  text: true,
  categoryId: true,
  inTodaySection: true,
  parentTaskId: true,
  indentLevel: true,
  userId: true,
});

export type InsertTask = z.infer<typeof insertTaskSchema>;
export type Task = typeof tasks.$inferSelect;

// User Schema
export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  username: text("username").notNull().unique(),
  email: text("email").notNull().unique(),
  password: text("password").notNull(),
});

export const insertUserSchema = createInsertSchema(users).pick({
  username: true,
  email: true,
  password: true,
});

export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof users.$inferSelect;

// AI Insights Cache Schema
export const insightsCache = pgTable("insights_cache", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => users.id),
  month: integer("month").notNull(),
  year: integer("year").notNull(),
  insights: text("insights").notNull(),
  generatedAt: timestamp("generated_at").notNull().defaultNow(),
}, (table) => ({
  userMonthYearUnique: unique().on(table.userId, table.month, table.year),
}));

export type InsightsCache = typeof insightsCache.$inferSelect;

// Repeating Tasks Schema
export const repeatingTasks = pgTable("repeating_tasks", {
  id: serial("id").primaryKey(),
  taskText: text("task_text").notNull(),
  repeatType: text("repeat_type").notNull(), // daily, weekly, monthly, quarterly
  targetCategoryId: integer("target_category_id").references(() => categories.id),
  creationTime: time("creation_time").notNull().default("07:00:00"),
  lastCreatedAt: timestamp("last_created_at").notNull().defaultNow(),
  active: boolean("active").notNull().default(true),
  userId: integer("user_id").references(() => users.id),
});

export const insertRepeatingTaskSchema = createInsertSchema(repeatingTasks, {
  taskText: (schema) => schema.max(MAX_TASK_TEXT_LENGTH),
}).pick({
  taskText: true,
  repeatType: true,
  targetCategoryId: true,
  creationTime: true,
  userId: true,
});

export type InsertRepeatingTask = z.infer<typeof insertRepeatingTaskSchema>;
export type RepeatingTask = typeof repeatingTasks.$inferSelect;

// AI usage per user per day, for the daily AI budget (server/aiBudget.ts).
export const aiUsage = pgTable("ai_usage", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => users.id),
  day: text("day").notNull(), // YYYY-MM-DD
  units: integer("units").notNull().default(0),
}, (table) => ({
  userDayUnique: unique().on(table.userId, table.day),
}));

export type AiUsage = typeof aiUsage.$inferSelect;
