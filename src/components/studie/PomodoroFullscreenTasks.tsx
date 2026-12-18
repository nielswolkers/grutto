import { useEffect, useState } from "react";
import {
  addYears,
  differenceInDays,
  differenceInMonths,
  differenceInWeeks,
  differenceInYears,
  endOfDay,
  format,
  isAfter,
  isBefore,
  isSameDay,
  startOfDay,
} from "date-fns";
import { nl } from "date-fns/locale";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Plus, Repeat, Clock } from "lucide-react";
import { toast } from "sonner";
import TaskCreateDialog from "@/components/tasks/TaskCreateDialog";
import TaskViewDialog from "@/components/tasks/TaskViewDialog";

type RepeatType = "daily" | "weekly" | "monthly" | "yearly" | null;
type Priority = "high" | "regular" | "low";

interface Task {
  id: string;
  title: string;
  description: string | null;
  due_date: string;
  due_time: string | null;
  priority: Priority;
  completed: boolean;
  completed_at: string | null;
  created_at: string;
  add_to_calendar: boolean;
  repeat_type: RepeatType;
  repeat_interval: number;
  repeat_end_date: string | null;
}

interface DisplayTask extends Task {
  isRepeatInstance?: boolean;
  originalTaskId?: string;
}

const truncateWords = (value: string, maxWords: number) => {
  const words = value.split(/\s+/);
  return words.length <= maxWords ? value : words.slice(0, maxWords).join(" ") + "...";
};

const shouldRepeatOnDate = (task: Task, targetDate: Date): boolean => {
  if (!task.repeat_type) return false;

  const taskStartDate = startOfDay(new Date(task.due_date));
  const target = startOfDay(targetDate);

  if (isBefore(target, taskStartDate)) return false;
  if (task.repeat_end_date && isAfter(target, new Date(task.repeat_end_date))) return false;
  if (isSameDay(target, taskStartDate)) return false;

  const interval = task.repeat_interval || 1;

  switch (task.repeat_type) {
    case "daily": {
      const daysDiff = differenceInDays(target, taskStartDate);
      return daysDiff > 0 && daysDiff % interval === 0;
    }
    case "weekly": {
      const weeksDiff = differenceInWeeks(target, taskStartDate);
      return weeksDiff > 0 && weeksDiff % interval === 0 && target.getDay() === taskStartDate.getDay();
    }
    case "monthly": {
      const monthsDiff = differenceInMonths(target, taskStartDate);
      return monthsDiff > 0 && monthsDiff % interval === 0 && target.getDate() === taskStartDate.getDate();
    }
    case "yearly": {
      const yearsDiff = differenceInYears(target, taskStartDate);
      return yearsDiff > 0 && yearsDiff % interval === 0 &&
        target.getDate() === taskStartDate.getDate() &&
        target.getMonth() === taskStartDate.getMonth();
    }
    default:
      return false;
  }
};

export default function PomodoroFullscreenTasks() {
  const { user } = useAuth();
  const [tasks, setTasks] = useState<DisplayTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState<DisplayTask | null>(null);
  const [viewOpen, setViewOpen] = useState(false);

  const loadTasks = async () => {
    if (!user) return;
    setLoading(true);

    try {
      const todayDate = new Date();
      const dateStr = format(todayDate, "yyyy-MM-dd");
      const { data: allTasks, error } = await supabase
        .from("tasks")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: true });

      if (error) throw error;

      const all = (allTasks as Task[]) || [];
      const display: DisplayTask[] = all.filter((task) => task.due_date === dateStr);

      const overdue = all.filter(
        (task) => task.due_date < dateStr && !task.completed && !task.repeat_type,
      );
      display.push(...overdue);

      const repeating = all.filter((task) => task.repeat_type && !task.completed);
      for (const task of repeating) {
        if (!shouldRepeatOnDate(task, todayDate)) continue;
        const existingInstance = all.find(
          (item) => item.title === task.title && item.due_date === dateStr && item.id !== task.id,
        );
        if (!existingInstance) {
          display.push({
            ...task,
            due_date: dateStr,
            completed: false,
            completed_at: null,
            isRepeatInstance: true,
            originalTaskId: task.id,
          });
        }
      }

      display.sort((a, b) => {
        if (a.due_time && b.due_time) return a.due_time.localeCompare(b.due_time);
        if (a.due_time) return -1;
        if (b.due_time) return 1;
        return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      });
      setTasks(display);
    } catch (error) {
      console.error("Failed to load Pomodoro tasks:", error);
      toast.error("Kon taken niet laden");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user) void loadTasks();
    else setLoading(false);
  }, [user]);

  const handleCreateTask = async (taskData: {
    title: string;
    description: string;
    priority: Priority;
    dueDate: Date;
    dueTime: string | null;
    addToCalendar: boolean;
    repeatType: RepeatType;
    repeatInterval: number;
    repeatEndDate: Date | null;
  }) => {
    if (!user) return;

    try {
      const { error } = await supabase.from("tasks").insert({
        user_id: user.id,
        title: truncateWords(taskData.title, 25),
        description: truncateWords(taskData.description, 200) || null,
        priority: taskData.priority,
        due_date: format(taskData.dueDate, "yyyy-MM-dd"),
        due_time: taskData.dueTime || null,
        add_to_calendar: taskData.addToCalendar,
        repeat_type: taskData.repeatType,
        repeat_interval: taskData.repeatInterval,
        repeat_end_date: taskData.repeatEndDate ? format(taskData.repeatEndDate, "yyyy-MM-dd") : null,
      });
      if (error) throw error;
      toast.success("Taak toegevoegd");
      await loadTasks();
    } catch (error) {
      console.error("Failed to add task:", error);
      toast.error("Kon taak niet toevoegen");
    }
  };

  const handleUpdateTask = async (task: Task) => {
    if (!user) return;

    try {
      const { error } = await supabase.from("tasks").update({
        title: truncateWords(task.title, 25),
        description: task.description ? truncateWords(task.description, 200) : null,
        priority: task.priority,
        due_date: task.due_date,
        due_time: task.due_time,
        add_to_calendar: task.add_to_calendar,
        repeat_type: task.repeat_type,
        repeat_interval: task.repeat_interval,
        repeat_end_date: task.repeat_end_date,
      }).eq("id", task.id);

      if (error) throw error;
      toast.success("Taak bijgewerkt");
      await loadTasks();
    } catch (error) {
      console.error("Failed to update task:", error);
      toast.error("Kon taak niet bijwerken");
    }
  };

  const handleToggleComplete = async (task: DisplayTask) => {
    if (!user) return;

    try {
      if (task.isRepeatInstance && task.originalTaskId) {
        const { error } = await supabase.from("tasks").insert({
          user_id: user.id,
          title: task.title,
          description: task.description,
          priority: task.priority,
          due_date: task.due_date,
          due_time: task.due_time,
          add_to_calendar: task.add_to_calendar,
          repeat_type: null,
          repeat_interval: 1,
          repeat_end_date: null,
          completed: true,
          completed_at: new Date().toISOString(),
        });
        if (error) throw error;
      } else {
        const { error } = await supabase.from("tasks").update({
          completed: !task.completed,
          completed_at: !task.completed ? new Date().toISOString() : null,
        }).eq("id", task.id);
        if (error) throw error;
      }
      await loadTasks();
    } catch (error) {
      console.error("Failed to toggle task:", error);
      toast.error("Kon taak niet bijwerken");
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    if (!user) return;

    try {
      const { error } = await supabase.from("tasks").delete().eq("id", taskId);
      if (error) throw error;
      toast.success("Taak verwijderd");
      await loadTasks();
    } catch (error) {
      console.error("Failed to delete task:", error);
      toast.error("Kon taak niet verwijderen");
    }
  };

  const isOverdue = (task: Task) =>
    isBefore(new Date(task.due_date), startOfDay(new Date())) && !task.completed;

  return (
    <aside className="flex h-full min-h-0 flex-col border-l border-border bg-background">
      <div className="shrink-0 border-b border-border px-5 pb-4 pt-14">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Vandaag</p>
        <div className="mt-1 flex items-center justify-between gap-3">
          <h2 className="text-xl font-semibold text-foreground">
            Taken
          </h2>
          <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
            {tasks.filter((task) => !task.completed).length} open
          </span>
        </div>
        <p className="mt-1 text-sm capitalize text-muted-foreground">
          {format(new Date(), "EEEE d MMMM", { locale: nl })}
        </p>
      </div>

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-4">
        {loading ? (
          <div className="flex justify-center py-10">
            <div className="h-7 w-7 animate-spin rounded-full border-b-2 border-primary" />
          </div>
        ) : tasks.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">Geen taken voor vandaag</p>
        ) : (
          tasks.map((task) => (
            <div
              key={task.id}
              onClick={() => {
                setSelectedTask(task);
                setViewOpen(true);
              }}
              className={
                "flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors hover:bg-muted/50 " +
                (task.completed ? "border-border/50 opacity-60" : isOverdue(task) ? "border-destructive/30" : "border-border")
              }
            >
              <Checkbox
                checked={task.completed}
                onCheckedChange={() => void handleToggleComplete(task)}
                onClick={(event) => event.stopPropagation()}
                className="mt-0.5 h-4 w-4 rounded-full border-2"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className={"min-w-0 flex-1 truncate text-sm font-medium " + (task.completed ? "text-muted-foreground line-through" : isOverdue(task) ? "text-destructive" : "text-foreground")}>
                    {task.title}
                  </p>
                  {!task.completed && task.priority !== "regular" && (
                    <span className={"shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium " + (task.priority === "high" ? "border-red-200 bg-red-100 text-red-700" : "border-gray-200 bg-gray-100 text-gray-600")}>
                      {task.priority === "high" ? "Hoog" : "Laag"}
                    </span>
                  )}
                </div>
                {task.description && !task.completed && (
                  <p className="mt-1 truncate text-xs text-muted-foreground">{task.description}</p>
                )}
                <div className="mt-1 flex items-center gap-2 text-[11px] text-muted-foreground">
                  {task.due_time && (
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {task.due_time.slice(0, 5)}
                    </span>
                  )}
                  {isOverdue(task) && <span className="text-destructive">Verlopen</span>}
                  {task.repeat_type && <Repeat className="h-3 w-3" />}
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="shrink-0 border-t border-border p-4">
        <Button type="button" onClick={() => setCreateOpen(true)} className="h-11 w-full rounded-full gap-2">
          <Plus className="h-4 w-4" />
          Nieuwe taak
        </Button>
      </div>

      <TaskCreateDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreateTask={handleCreateTask}
        initialDate={new Date()}
      />
      <TaskViewDialog
        open={viewOpen}
        onOpenChange={setViewOpen}
        task={selectedTask}
        onUpdateTask={handleUpdateTask}
        onDeleteTask={handleDeleteTask}
      />
    </aside>
  );
}
