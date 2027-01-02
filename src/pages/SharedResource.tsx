import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Loader2, MessageCircle } from "lucide-react";
import YouTubeLogo from "@/components/YouTubeLogo";
import { toast } from "sonner";

type SharedRow = {
  id: string;
  resource_type: "youtube_video" | "scholar_thread";
  title: string;
  payload: Record<string, any>;
  shared_at: string;
};

export default function SharedResource() {
  const { shareId } = useParams<{ shareId: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [row, setRow] = useState<SharedRow | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => () => {
    window.dispatchEvent(new CustomEvent("grutto-ai-context", { detail: null }));
  }, []);

  useEffect(() => {
    if (!user || !shareId) return;
    let active = true;
    (async () => {
      const { data, error } = await (supabase as any)
        .from("grutto_resource_shares")
        .select("id,resource_type,title,payload,shared_at")
        .eq("id", shareId)
        .single();
      if (!active) return;
      if (error || !data) {
        toast.error("Dit gedeelde item bestaat niet meer of je hebt geen toegang.");
        setRow(null);
      } else {
        setRow(data as SharedRow);
      }
      setLoading(false);
    })();
    return () => { active = false; };
  }, [user?.id, shareId]);

  const sharedVideo = row?.resource_type === "youtube_video"
    ? row.payload?.video || {}
    : row?.payload?.youtube_video || {};

  const askAboutVideo = () => {
    if (!row || !sharedVideo?.video_id) return;
    const video = sharedVideo;
    window.dispatchEvent(new CustomEvent("grutto-ai-context", {
      detail: {
        youtube_video: {
          video_id: video.video_id,
          title: video.title || row.title,
          description: "",
          channel_name: video.channel_name || "",
          channel_url: video.channel_url || "",
          video_url: video.video_url || `https://www.youtube.com/watch?v=${video.video_id}`,
          transcript_available: Boolean(video.transcript?.trim()),
          transcript: String(video.transcript || "").slice(0, 45000),
          transcript_file_name: video.transcript_file_name || null,
        },
      },
    }));
    window.dispatchEvent(new CustomEvent("grutto-ai-open", { detail: { mode: "youtube" } }));
  };

  if (loading) return <div className="flex min-h-[260px] items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  if (!row) return <div className="space-y-4 py-10 text-center"><p className="text-muted-foreground">Gedeeld item niet gevonden.</p><Button variant="outline" onClick={() => navigate(-1)}>Terug</Button></div>;

  const video = row.payload?.video || {};
  const messages = Array.isArray(row.payload?.messages) ? row.payload.messages : [];
  const conversationVideo = row.resource_type === "scholar_thread" ? row.payload?.youtube_video : null;

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5">
      <Button variant="ghost" className="rounded-full px-3" onClick={() => navigate(-1)}><ArrowLeft className="mr-2 h-4 w-4" /> Terug</Button>
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-muted">
          {row.resource_type === "youtube_video" ? <YouTubeLogo className="h-5 w-5" /> : <MessageCircle className="h-5 w-5" />}
        </div>
        <div className="min-w-0">
          <h1 className="truncate text-xl font-semibold">{row.title}</h1>
          <p className="text-xs text-muted-foreground">Binnen Grutto gedeeld</p>
        </div>
      </div>
      {row.resource_type === "youtube_video" ? (
        <div className="space-y-4">
          {video.video_id ? (
            <div className="aspect-video overflow-hidden rounded-2xl bg-black">
              <iframe title={row.title} src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(video.video_id)}?autoplay=0&controls=1&rel=0`} className="h-full w-full" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
            </div>
          ) : <p className="rounded-xl bg-muted p-4 text-sm">De videolink ontbreekt in deze gedeelde post.</p>}
          <div className="flex flex-wrap items-center gap-2">
            <Button className="rounded-full" onClick={askAboutVideo}><YouTubeLogo className="mr-2 h-4 w-4" /> Vraag Grutto AI over deze video</Button>
            {video.transcript_file_name && <span className="text-xs text-muted-foreground">Transcript: {video.transcript_file_name}</span>}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {conversationVideo?.video_id && (
            <div className="space-y-3">
              <div className="aspect-video overflow-hidden rounded-2xl bg-black">
                <iframe title={conversationVideo.title || row.title} src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(conversationVideo.video_id)}?autoplay=0&controls=1&rel=0`} className="h-full w-full" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
              </div>
              <Button className="rounded-full" onClick={askAboutVideo}><YouTubeLogo className="mr-2 h-4 w-4" /> Vraag Grutto AI over deze video</Button>
            </div>
          )}
          {messages.map((message: any, index: number) => (
            <div key={index} className={"max-w-[88%] whitespace-pre-wrap rounded-2xl px-4 py-3 text-sm leading-6 " + (message.role === "user" ? "ml-auto bg-muted" : "border bg-card")}>
              <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{message.role === "user" ? "Jij" : "Grutto AI"}</p>
              {String(message.content || "")}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
