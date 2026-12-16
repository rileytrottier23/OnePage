import { describe, it, expect, vi, beforeEach } from "vitest";
import { createElement } from "react";
import { render, screen, waitFor, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import AiTray from "./AiTray";
import { queryClient as sharedQc } from "@/lib/queryClient";
import { requestNextStep } from "@/lib/aiTray";

const { mockApiRequest } = vi.hoisted(() => ({ mockApiRequest: vi.fn() }));

vi.mock("@/lib/queryClient", async () => {
  const { QueryClient } = await import("@tanstack/react-query");
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return { apiRequest: mockApiRequest, queryClient: qc };
});

const json = (body: unknown) => ({ json: async () => body });

function renderTray(onSwitchToClassic = vi.fn()) {
  sharedQc.setQueryData(["/api/categories"], [{ id: 5, name: "Work", userId: 1 }]);
  sharedQc.setQueryData(["/api/tasks"], [{ id: 9, text: "plan offsite" }]);
  const Wrapper = ({ children }: { children: React.ReactNode }) =>
    createElement(QueryClientProvider, { client: sharedQc }, children);
  render(createElement(AiTray, { onSwitchToClassic }), { wrapper: Wrapper });
  return { onSwitchToClassic };
}

describe("AiTray", () => {
  beforeEach(() => {
    mockApiRequest.mockReset();
    sharedQc.clear();
  });

  it("turns a brain dump into cards, adds one, and undoes it", async () => {
    const user = userEvent.setup();
    mockApiRequest.mockImplementation(async (method: string, url: string) => {
      if (url === "/api/ai/brain-dump") {
        return json({
          tasks: [
            { text: "Email Sam", categoryId: 5, today: false },
            { text: "Buy milk", categoryId: null, today: false },
          ],
          remaining: 24,
        });
      }
      if (method === "POST" && url === "/api/tasks") return json({ id: 77 });
      return json({});
    });
    renderTray();

    await user.type(screen.getByLabelText("Brain dump"), "email sam, milk");
    await user.keyboard("{Control>}{Enter}{/Control}");

    expect(await screen.findByText("Email Sam")).toBeInTheDocument();
    expect(screen.getByText("Buy milk")).toBeInTheDocument();
    expect(screen.getByText("24 AI actions left today")).toBeInTheDocument();
    expect(mockApiRequest).toHaveBeenCalledWith("POST", "/api/ai/brain-dump", { text: "email sam, milk" });

    // Enter on the focused card list adds the top card.
    await user.keyboard("{Enter}");
    await waitFor(() =>
      expect(mockApiRequest).toHaveBeenCalledWith("POST", "/api/tasks", {
        text: "Email Sam",
        categoryId: 5,
        inTodaySection: false,
      }),
    );
    await waitFor(() => expect(screen.queryByText("Email Sam")).not.toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: /undo/i }));
    await waitFor(() => expect(mockApiRequest).toHaveBeenCalledWith("DELETE", "/api/tasks/77"));
    expect(await screen.findByText("Email Sam")).toBeInTheDocument();
  });

  it("skips a card without saving anything", async () => {
    const user = userEvent.setup();
    mockApiRequest.mockResolvedValue(json({ tasks: [{ text: "Water plants", categoryId: null, today: true }], remaining: 3 }));
    renderTray();
    await user.type(screen.getByLabelText("Brain dump"), "plants");
    await user.keyboard("{Control>}{Enter}{/Control}");
    await screen.findByText("Water plants");

    await user.click(screen.getByRole("button", { name: "Skip" }));
    expect(screen.queryByText("Water plants")).not.toBeInTheDocument();
    expect(mockApiRequest).toHaveBeenCalledTimes(1);
  });

  it("shows the budget message without the error code", async () => {
    const user = userEvent.setup();
    mockApiRequest.mockRejectedValue(new Error("429: AI_QUOTA_EXCEEDED: You've used today's AI actions."));
    renderTray();
    await user.type(screen.getByLabelText("Brain dump"), "stuff");
    await user.keyboard("{Control>}{Enter}{/Control}");
    expect(await screen.findByRole("alert")).toHaveTextContent("You've used today's AI actions.");
  });

  it("offers a next step for a task and saves it when used", async () => {
    const user = userEvent.setup();
    mockApiRequest.mockImplementation(async (_method: string, url: string) =>
      url === "/api/ai/next-step" ? json({ taskId: 9, oldText: "plan offsite", text: "Email Sam for venues", remaining: 20 }) : json({}),
    );
    renderTray();

    act(() => requestNextStep(9));
    expect(await screen.findByText("Email Sam for venues")).toBeInTheDocument();
    expect(screen.getByText("plan offsite")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Use" }));
    await waitFor(() =>
      expect(mockApiRequest).toHaveBeenCalledWith("PATCH", "/api/tasks/9", { text: "Email Sam for venues" }),
    );
  });

  it("uses the server's old text for undo, even when the task is not cached", async () => {
    const user = userEvent.setup();
    mockApiRequest.mockImplementation(async (_method: string, url: string) =>
      url === "/api/ai/next-step" ? json({ taskId: 42, oldText: "sort garage", text: "Clear one shelf", remaining: 20 }) : json({}),
    );
    renderTray();
    act(() => requestNextStep(42));
    await user.click(await screen.findByRole("button", { name: "Use" }));
    await user.keyboard("{Control>}z{/Control}");
    await waitFor(() =>
      expect(mockApiRequest).toHaveBeenCalledWith("PATCH", "/api/tasks/42", { text: "sort garage" }),
    );
  });

  it("adds a card only once when Enter is pressed twice quickly", async () => {
    const user = userEvent.setup();
    let finishSave: (v: unknown) => void = () => {};
    mockApiRequest.mockImplementation(async (method: string, url: string) => {
      if (url === "/api/ai/brain-dump") return json({ tasks: [{ text: "Email Sam", categoryId: 5, today: false }], remaining: 9 });
      if (method === "POST" && url === "/api/tasks") return new Promise((r) => (finishSave = () => r(json({ id: 5 }))));
      return json({});
    });
    renderTray();
    await user.type(screen.getByLabelText("Brain dump"), "email sam");
    await user.keyboard("{Control>}{Enter}{/Control}");
    await screen.findByText("Email Sam");
    await user.keyboard("{Enter}{Enter}");
    act(() => finishSave(undefined));
    await waitFor(() => expect(screen.queryByText("Email Sam")).not.toBeInTheDocument());
    expect(mockApiRequest.mock.calls.filter(([m, u]) => m === "POST" && u === "/api/tasks")).toHaveLength(1);
  });

  it("skips with Escape and undoes with Ctrl+Z after the last card is gone", async () => {
    const user = userEvent.setup();
    mockApiRequest.mockResolvedValue(json({ tasks: [{ text: "Water plants", categoryId: null, today: true }], remaining: 3 }));
    renderTray();
    await user.type(screen.getByLabelText("Brain dump"), "plants");
    await user.keyboard("{Control>}{Enter}{/Control}");
    await screen.findByText("Water plants");
    await user.keyboard("{Escape}");
    expect(screen.queryByText("Water plants")).not.toBeInTheDocument();
    await user.keyboard("{Control>}z{/Control}");
    expect(await screen.findByText("Water plants")).toBeInTheDocument();
  });

  it("switches to the classic view", async () => {
    const user = userEvent.setup();
    const { onSwitchToClassic } = renderTray();
    await user.click(screen.getByRole("button", { name: "Classic view" }));
    expect(onSwitchToClassic).toHaveBeenCalled();
  });
});
