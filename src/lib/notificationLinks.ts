export function notificationDestination(notification: {
  type: string;
  file_id?: string | null;
  message: string;
  group_id?: string | null;
  group_message_id?: string | null;
}) {
  if (notification.file_id) return "/materialen/preview/" + notification.file_id;

  if (notification.type === "group_post") {
    const groupId = notification.group_id || notification.message.match(/\[group_id:([0-9a-f-]{36})\]/i)?.[1];
    const postId = notification.group_message_id || notification.message.match(/\[post_id:([0-9a-f-]{36})\]/i)?.[1];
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


/** Builds the canonical Grutto video-player route for a shared YouTube resource. */
export function youtubeVideoDestination(video: Record<string, unknown> | null | undefined) {
  const videoId = typeof video?.video_id === "string" ? video.video_id.trim() : "";
  if (!videoId) return null;

  let rawSlug = typeof video?.channel_slug === "string" ? video.channel_slug.trim() : "";
  if (!rawSlug && typeof video?.channel_url === "string") {
    try {
      rawSlug = new URL(video.channel_url).pathname.split("/").filter(Boolean).pop() || "";
    } catch {
      rawSlug = "";
    }
  }
  if (!rawSlug && typeof video?.channel_name === "string") rawSlug = video.channel_name;

  let normalizedSlug = rawSlug.trim();
  if (normalizedSlug.startsWith("/")) normalizedSlug = normalizedSlug.slice(1);
  if (normalizedSlug.startsWith("@")) normalizedSlug = normalizedSlug.slice(1);
  const channelSlug = normalizedSlug
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

  // A fallback slug is valid: the video player resolves the video by ID when
  // a legacy or shared channel slug does not match the catalog exactly.
  return "/video/" + encodeURIComponent(videoId) + "/" + (channelSlug || "video");
}
