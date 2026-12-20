import { supabase } from "@/integrations/supabase/client";

interface EnsureGroupPostNotificationsArgs {
  groupId: string;
  postId: string;
  senderId: string;
}

/**
 * Ensure that all other group participants receive a post notification.
 * The database trigger normally creates these. This client-side check is a
 * fallback for projects where the migration has not yet been applied.
 */
export async function ensureStudyGroupPostNotifications({
  groupId,
  postId,
  senderId,
}: EnsureGroupPostNotificationsArgs): Promise<void> {
  try {
    const [groupResult, membersResult, adminsResult, existingResult] = await Promise.all([
      supabase.from("study_groups").select("name, owner_id").eq("id", groupId).maybeSingle(),
      supabase.from("group_members").select("user_id").eq("group_id", groupId).eq("status", "accepted"),
      supabase.from("group_admins").select("user_id").eq("group_id", groupId),
      supabase.from("notifications").select("recipient_id").eq("group_message_id", postId),
    ]);

    if (groupResult.error) throw groupResult.error;
    if (membersResult.error) throw membersResult.error;
    if (adminsResult.error) {
      console.warn("Could not load study-group admins for notifications:", adminsResult.error);
    }

    const recipients = new Set<string>();
    if (groupResult.data?.owner_id) recipients.add(groupResult.data.owner_id);
    (membersResult.data || []).forEach((member) => recipients.add(member.user_id));
    (adminsResult.data || []).forEach((admin) => recipients.add(admin.user_id));
    recipients.delete(senderId);

    if (recipients.size === 0) return;

    const schemaHasPostColumns = !existingResult.error;
    if (existingResult.error && !(
      existingResult.error.code === "42703" ||
      /group_message_id|column .* does not exist/i.test(existingResult.error.message || "")
    )) {
      throw existingResult.error;
    }

    const alreadyNotified = new Set((existingResult.data || []).map((row) => row.recipient_id));
    const missingRecipients = [...recipients].filter((recipientId) => !alreadyNotified.has(recipientId));
    if (missingRecipients.length === 0) return;

    const groupName = groupResult.data?.name || "je studiegroep";
    const baseMessage = "heeft een nieuw bericht geplaatst in \"" + groupName + "\".";

    if (schemaHasPostColumns) {
      const { error } = await supabase.from("notifications").insert(missingRecipients.map((recipientId) => ({
        recipient_id: recipientId,
        sender_id: senderId,
        type: "group_post",
        message: baseMessage,
        group_id: groupId,
        group_message_id: postId,
      })));
      if (!error || error.code === "23505") return;

      if (!(error.code === "42703" || /group_message_id|group_id|column .* does not exist/i.test(error.message || ""))) {
        throw error;
      }
    }

    // Backward-compatible fallback for deployments that have not applied
    // the two metadata columns yet. The page can recover IDs from these tags.
    const taggedMessage = baseMessage + " [group_id:" + groupId + "] [post_id:" + postId + "]";
    const { error: fallbackError } = await supabase.from("notifications").insert(missingRecipients.map((recipientId) => ({
      recipient_id: recipientId,
      sender_id: senderId,
      type: "group_post",
      message: taggedMessage,
    })));
    // A unique-index conflict means the database trigger already inserted
    // this same recipient/post pair between the initial lookup and fallback.
    if (fallbackError && fallbackError.code !== "23505") throw fallbackError;
  } catch (error) {
    // A notification failure must never roll back or make a successful post fail.
    console.error("Could not ensure study-group post notifications:", error);
  }
}
