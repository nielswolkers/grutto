export function notificationDestination(notification: { type: string; file_id?: string | null; message: string }) {
  if (notification.file_id) return \`/materialen/preview/\${notification.file_id}\`;

  if (notification.type === "studyset_share") {
    // Copy shares use their own invitation ID; Live shares open the source set.
    const copyMatch = notification.message.match(/\/studieset-kopie\/([0-9a-f]{8}-[0-9a-f-]{27,})/i);
    if (copyMatch) return \`/studieset-kopie/\${copyMatch[1]}\`;

    const liveMatch = notification.message.match(/\/studieset\/([0-9a-f]{8}-[0-9a-f-]{27,})/i);
    if (liveMatch) return \`/studieset/\${liveMatch[1]}\`;
  }

  return null;
}
