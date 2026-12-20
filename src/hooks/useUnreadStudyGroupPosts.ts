import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

const READ_EVENT = "grutto-group-posts-read";

/** Returns the study groups that contain posts or polls the current user has not read yet. */
export function useUnreadStudyGroupPosts(userId: string | undefined) {
  const [unreadGroupIds, setUnreadGroupIds] = useState<Set<string>>(new Set());

  const refreshUnreadGroups = useCallback(async () => {
    if (!userId) {
      setUnreadGroupIds(new Set());
      return;
    }

    const { data, error } = await (supabase.rpc as any)("get_unread_study_group_post_groups");
    if (error) {
      console.warn("Kon ongelezen groepsposts niet laden:", error);
      return;
    }

    setUnreadGroupIds(new Set(((data || []) as Array<{ group_id: string }>).map((row) => row.group_id)));
  }, [userId]);

  useEffect(() => {
    if (!userId) {
      setUnreadGroupIds(new Set());
      return;
    }

    void refreshUnreadGroups();

    const handleRead = () => { void refreshUnreadGroups(); };
    const handleVisibility = () => {
      if (document.visibilityState === "visible") void refreshUnreadGroups();
    };

    window.addEventListener(READ_EVENT, handleRead);
    document.addEventListener("visibilitychange", handleVisibility);

    const channel = supabase
      .channel(`unread-study-posts-${userId}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", {
        event: "INSERT",
        schema: "public",
        table: "group_messages",
      }, (payload) => {
        if ((payload.new as { sender_id?: string }).sender_id !== userId) {
          void refreshUnreadGroups();
        }
      })
      .on("postgres_changes", {
        event: "INSERT",
        schema: "public",
        table: "polls",
      }, (payload) => {
        if ((payload.new as { created_by?: string }).created_by !== userId) {
          void refreshUnreadGroups();
        }
      })
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "study_group_post_reads",
        filter: `user_id=eq.${userId}`,
      }, refreshUnreadGroups)
      .subscribe();

    return () => {
      window.removeEventListener(READ_EVENT, handleRead);
      document.removeEventListener("visibilitychange", handleVisibility);
      void supabase.removeChannel(channel);
    };
  }, [userId, refreshUnreadGroups]);

  return { unreadGroupIds, refreshUnreadGroups };
}
