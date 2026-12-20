export function notificationDestination(notification: {
  type: string;
  file_id?: string | null;
  message: string;
  group_id?: string | null;
  group_message_id?: string | null;
}) {
  if (notification.file_id) return "/materialen/preview/" + notification.file_id;

  if (notification.type === "group_post") {
    const groupId = notification.group_id || notification.message.match(/\\[group_id:([0-9a-f-]{36})\\]/i)?.[1];
    const postId = notification.group_message_id || notification.message.match(/\\[post_id:([0-9a-f-]{36})\\]/i)?.[1];
    if (groupId && postId) {
      const params = new URLSearchParams({ groupId, postId });
      return "/studie?" + params.toString();
    }
  }

  if (notification.type === "studyset_share") {
    // Copy shares use their own invitation ID; Live shares open the source set.
    const idPattern = "([0-9a-f]{8}-[0-9a-f-]{27,})";
    const copyMatch = notification.message.match(new RegExp("/studieset-kopie/" + idPattern, "i"));
    if (copyMatch) return "/studieset-kopie/" + copyMatch[1];

    const liveMatch = notification.message.match(new RegExp("/studieset/" + idPattern, "i"));
    if (liveMatch) return "/studieset/" + liveMatch[1];
  }

  return null;
}
