import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Link } from "wouter";
import { apiRequest } from "@/lib/queryClient";
import { queryClient } from "@/lib/queryClient";
import TodaySection from "@/components/TodaySection";
import CategorySection from "@/components/CategorySection";
import Header from "@/components/Header";
import { Button } from "@/components/ui/button";
import { PlusIcon, Settings, Archive as ArchiveIcon, Check } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DndContext, closestCenter, pointerWithin, DragEndEvent } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { Task, Category } from "@shared/schema";
import { sortTasksForDisplay, SIDEBAR_TOGGLE_EVENT } from "@/lib/taskOrder";
import AiTray from "@/components/AiTray";
import { useViewMode } from "@/lib/aiTray";

export default function Home() {
  const [isAddCategoryDialogOpen, setIsAddCategoryDialogOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [viewMode, setViewMode] = useViewMode();
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() => {
    // Check localStorage for saved preference, default to false (expanded)
    const savedState = localStorage.getItem("sidebar-collapsed");
    return savedState ? JSON.parse(savedState) : false;
  });
  
  // Follow the sidebar: Header fires SIDEBAR_TOGGLE_EVENT in this tab, and the
  // storage event covers other tabs.
  useEffect(() => {
    const syncFromStorage = () => {
      const savedState = localStorage.getItem("sidebar-collapsed");
      if (savedState !== null) {
        setIsSidebarCollapsed(JSON.parse(savedState));
      }
    };

    window.addEventListener('storage', syncFromStorage);
    window.addEventListener(SIDEBAR_TOGGLE_EVENT, syncFromStorage);

    return () => {
      window.removeEventListener('storage', syncFromStorage);
      window.removeEventListener(SIDEBAR_TOGGLE_EVENT, syncFromStorage);
    };
  }, []);

  const { data: tasks = [], isLoading: tasksLoading } = useQuery<Task[]>({
    queryKey: ["/api/tasks"]
  });
  
  const { data: categories = [], isLoading: categoriesLoading } = useQuery<Category[]>({
    queryKey: ["/api/categories"]
  });

  const addCategoryMutation = useMutation({
    mutationFn: (name: string) => {
      return apiRequest("POST", "/api/categories", { name })
        .then(res => res.json());
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/categories"] });
      setIsAddCategoryDialogOpen(false);
      setNewCategoryName("");
    }
  });
  
  // Move task to a different category
  const moveTaskMutation = useMutation({
    mutationFn: ({ taskId, categoryId }: { taskId: number, categoryId: number }) => {
      return apiRequest("PATCH", `/api/tasks/${taskId}/category`, { categoryId })
        .then(res => res.json());
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/tasks"] });
    }
  });
  
  // Mutation for reordering tasks
  const reorderTaskMutation = useMutation({
    mutationFn: ({ taskId, targetTaskId, position }: { taskId: number, targetTaskId: number, position: 'before' | 'after' }) => {
      return apiRequest("PATCH", `/api/tasks/${taskId}/reorder`, { 
        targetTaskId,
        position
      }).then(res => res.json());
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/tasks"] });
    }
  });
  
  // Archive completed tasks
  const archiveCompletedTasksMutation = useMutation({
    mutationFn: () => {
      return apiRequest("POST", `/api/tasks/archive`)
        .then(res => res.json());
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/tasks"] });
    }
  });

  const handleAddCategory = () => {
    if (newCategoryName.trim() !== "") {
      addCategoryMutation.mutate(newCategoryName.trim());
    }
  };

  if (tasksLoading || categoriesLoading) {
    return (
      <div className="container mx-auto px-4 sm:px-6 max-w-3xl py-6">
        <div className="animate-pulse space-y-6">
          <div className="h-10 bg-card rounded"></div>
          <div className="h-60 bg-card rounded"></div>
          <div className="h-60 bg-card rounded"></div>
        </div>
      </div>
    );
  }

  // Handle drag end for moving tasks between categories or reordering
  // Tasks shown in the same section as this one (Today, or its category).
  const sectionTasks = (task: Task) =>
    tasks.filter(t => task.inTodaySection
      ? t.inTodaySection
      : !t.inTodaySection && t.categoryId === task.categoryId);

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    
    if (!over) return;
    
    // Extract the data from the active and over elements
    const activeData = active.data.current;
    const overData = over.data.current;
    
    // Case 1: Move task to a different category
    if (
      activeData?.type === 'task' && 
      overData?.type === 'category' && 
      activeData.task.categoryId !== overData.categoryId
    ) {
      moveTaskMutation.mutate({
        taskId: activeData.task.id,
        categoryId: overData.categoryId
      });
    }
    
    // Case 2: Reorder tasks within the same category or today section
    else if (
      activeData?.type === 'task' &&
      overData?.type === 'task' &&
      activeData.task.id !== overData.task.id
    ) {
      // Check if both tasks are in the same section (today or same category)
      const sameSection = 
        (activeData.sourceSection === 'today' && overData.sourceSection === 'today') ||
        (activeData.sourceSection === 'category' && 
         overData.sourceSection === 'category' && 
         activeData.task.categoryId === overData.task.categoryId);
         
      if (sameSection) {
        // Moving up places it before the target, moving down after it,
        // judged by the order the section shows.
        const shown = sortTasksForDisplay(sectionTasks(activeData.task)).map(t => t.id);
        const movingUp = shown.indexOf(activeData.task.id) > shown.indexOf(overData.task.id);

        reorderTaskMutation.mutate({
          taskId: activeData.task.id,
          targetTaskId: overData.task.id,
          position: movingUp ? 'before' : 'after'
        });
      }
    }
  };

  return (
    <div className="flex min-h-screen">
      {/* Main content area - shifted to right to make room for side menu on desktop */}
      <div className={`flex-1 transition-all duration-300 ${
            isSidebarCollapsed ? 'md:ml-[70px]' : 'md:ml-[240px]'
          }`}>
        <div className="py-6 px-4 sticky top-0 bg-background z-10">
          <Header />
        </div>

        <div className="px-4 md:px-6 max-w-3xl mx-auto pb-16">
          <DndContext 
            collisionDetection={pointerWithin}
            onDragEnd={handleDragEnd}
          >
            <main>
              {viewMode === "new" ? (
                <AiTray onSwitchToClassic={() => setViewMode("classic")} />
              ) : (
                <div className="text-right mb-2">
                  <button
                    className="text-xs text-muted-foreground hover:text-primary hover:underline underline-offset-2"
                    onClick={() => setViewMode("new")}
                  >
                    Try the new AI view
                  </button>
                </div>
              )}

              {/* Today Section */}
              <SortableContext 
                items={sortTasksForDisplay(tasks.filter(t => t.inTodaySection)).map(t => `task-${t.id}`)}
                strategy={verticalListSortingStrategy}
              >
                <TodaySection tasks={tasks} />
              </SortableContext>

              {/* Category Sections */}
              {categories.map(category => {
                const categoryTasks = tasks.filter(task => 
                  task.categoryId === category.id && !task.inTodaySection
                );
                
                return (
                  <SortableContext
                    key={category.id}
                    items={sortTasksForDisplay(categoryTasks).map(t => `task-${t.id}`)}
                    strategy={verticalListSortingStrategy}
                  >
                    <CategorySection 
                      key={category.id} 
                      category={category} 
                      tasks={categoryTasks}
                    />
                  </SortableContext>
                );
              })}

              <Button 
                className="w-full py-3 px-4 bg-card hover:bg-opacity-90 rounded-md flex items-center justify-center text-primary mb-6"
                variant="ghost"
                onClick={() => setIsAddCategoryDialogOpen(true)}
              >
                <PlusIcon className="h-5 w-5 mr-2" />
                Add New Category
              </Button>

              <div className="text-center mb-6">
                <Link href="/archive">
                  <Button variant="ghost" className="text-muted-foreground hover:text-primary inline-flex items-center">
                    <ArchiveIcon className="h-5 w-5 mr-2" />
                    View Archived Tasks
                  </Button>
                </Link>
              </div>
            </main>
          </DndContext>
        </div>
      </div>

      <Dialog open={isAddCategoryDialogOpen} onOpenChange={setIsAddCategoryDialogOpen}>
        <DialogContent className="bg-card">
          <DialogHeader>
            <DialogTitle>Add New Category</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="name">Category Name</Label>
              <Input 
                id="name" 
                placeholder="Enter category name" 
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button 
              variant="outline" 
              onClick={() => setIsAddCategoryDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button 
              onClick={handleAddCategory}
              disabled={addCategoryMutation.isPending || newCategoryName.trim() === ""}
            >
              Add Category
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}