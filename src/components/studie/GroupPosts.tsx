import { useState, useEffect, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { ensureStudyGroupPostNotifications } from "@/lib/studyGroupNotifications";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { LinkifiedText, extractMentions } from "@/components/LinkifiedText";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { useVerifiedUsers } from "@/hooks/useVerifiedStatus";
import { PostReactions } from "./PostReactions";
import { PollCard } from "./PollCard";
import { CreatePollDialog } from "./CreatePollDialog";
import { 
  Image as ImageIcon, 
  FileText, 
  X, 
  Send,
  MoreHorizontal,
  Trash2,
  MessageCircle,
  ChevronDown,
  ChevronUp,
  BarChart3,
  Video,
  Edit,
  Pin,
  PinOff,
  Repeat2,
  BookOpen,
  ChevronRight
} from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";
import { nl } from "date-fns/locale";
import GradeSharePreview from "@/components/GradeSharePreview";
import { parseGradeShareMessage, stripGradeShareMetadata } from "@/lib/gradeShare";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";

interface GroupPost {
  id: string;
  group_id: string;
  user_id: string;
  content: string | null;
  image_url: string | null;
  video_url: string | null;
  file_url: string | null;
  file_name: string | null;
  study_set_id: string | null;
  study_set?: { id: string; title: string; emoji: string | null; card_count: number };
  is_pinned: boolean;
  created_at: string;
  profile?: {
    user_id: string;
    username: string;
    full_name: string;
    display_name: string | null;
    avatar_url: string | null;
  };
  comment_count?: number;
}

interface Comment {
  id: string;
  user_id: string;
  content: string;
  created_at: string;
  profile?: {
    user_id: string;
    username: string;
    full_name: string;
    display_name: string | null;
    avatar_url: string | null;
  };
}

interface Profile {
  user_id: string;
  username: string;
  full_name: string;
  display_name: string | null;
  avatar_url: string | null;
}

interface Poll {
  id: string;
  question: string;
  created_at: string;
  created_by: string;
  group_id: string;
  options: any[];
}

interface GroupPostsProps {
  groupId: string;
  isPublicGroup?: boolean;
  isAdmin?: boolean;
}

export function GroupPosts({ groupId, isPublicGroup = false, isAdmin = true }: GroupPostsProps) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const targetPostId = searchParams.get("postId");
  const { verifiedUserIds } = useVerifiedUsers();
  const [posts, setPosts] = useState<GroupPost[]>([]);
  const [loading, setLoading] = useState(true);

  // New post state
  const [newContent, setNewContent] = useState("");
  const [selectedImage, setSelectedImage] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [selectedVideo, setSelectedVideo] = useState<File | null>(null);
  const [videoPreview, setVideoPreview] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isPublishing, setIsPublishing] = useState(false);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Delete state
  const [postToDelete, setPostToDelete] = useState<GroupPost | null>(null);

  // Edit state
  const [postToEdit, setPostToEdit] = useState<GroupPost | null>(null);
  const [editContent, setEditContent] = useState("");
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // User profile for the composer
  const [myProfile, setMyProfile] = useState<Profile | null>(null);

  // Comments state
  const [expandedComments, setExpandedComments] = useState<Set<string>>(new Set());
  const [commentsMap, setCommentsMap] = useState<Map<string, Comment[]>>(new Map());
  const [newComments, setNewComments] = useState<Map<string, string>>(new Map());
  const [postingComment, setPostingComment] = useState<string | null>(null);

  // Polls state
  const [polls, setPolls] = useState<Poll[]>([]);
  const [showPollDialog, setShowPollDialog] = useState(false);

  useEffect(() => {
    loadPosts();
    loadPolls();
    loadMyProfile();

    const channel = supabase
      .channel(`group-posts-${groupId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "group_messages",
          filter: `group_id=eq.${groupId}`,
        },
        () => loadPosts()
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "polls",
          filter: `group_id=eq.${groupId}`,
        },
        () => {
          loadPolls();
          loadPosts();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [groupId, user?.id]);

  // Handle Ctrl+V paste for images
  useEffect(() => {
    const handlePaste = async (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;

      for (const item of items) {
        if (item.type.startsWith('image/')) {
          e.preventDefault();
          const file = item.getAsFile();
          if (file) {
            setSelectedImage(file);
            setSelectedFile(null);
            const reader = new FileReader();
            reader.onload = (ev) => setImagePreview(ev.target?.result as string);
            reader.readAsDataURL(file);
            toast.success("Afbeelding geplakt");
          }
          break;
        }
      }
    };

    document.addEventListener('paste', handlePaste);
    return () => document.removeEventListener('paste', handlePaste);
  }, []);

  const loadMyProfile = async () => {
    if (!user) return;
    const { data } = await supabase
      .from("profiles")
      .select("user_id, username, full_name, display_name, avatar_url")
      .eq("user_id", user.id)
      .single();
    if (data) setMyProfile(data);
  };

  const loadPolls = async () => {
    try {
      const { data: pollsData } = await supabase
        .from("polls")
        .select("id, question, created_at, created_by, group_id")
        .eq("group_id", groupId)
        .order("created_at", { ascending: false });

      if (!pollsData || pollsData.length === 0) {
        setPolls([]);
        return;
      }

      // Load options and votes for each poll
      const pollIds = pollsData.map(p => p.id);
      const { data: optionsData } = await supabase
        .from("poll_options")
        .select("id, poll_id, option_text, sort_order")
        .in("poll_id", pollIds);

      const { data: votesData } = await supabase
        .from("poll_votes")
        .select("id, poll_id, option_id, user_id")
        .in("poll_id", pollIds);

      // Get voter profiles
      const voterIds = [...new Set(votesData?.map(v => v.user_id) || [])];
      const { data: voterProfiles } = voterIds.length > 0 ? await supabase
        .from("profiles")
        .select("user_id, avatar_url, full_name")
        .in("user_id", voterIds) : { data: [] };

      const enrichedPolls = pollsData.map(poll => ({
        ...poll,
        group_id: poll.group_id,
        options: (optionsData || [])
          .filter(o => o.poll_id === poll.id)
          .map(opt => ({
            ...opt,
            votes: (votesData || [])
              .filter(v => v.option_id === opt.id)
              .map(vote => ({
                ...vote,
                profile: voterProfiles?.find(p => p.user_id === vote.user_id)
              }))
          }))
      }));

      setPolls(enrichedPolls);
    } catch (error) {
      console.error("Failed to load polls:", error);
    }
  };

  const loadPosts = async () => {
    try {
      const { data, error } = await supabase
        .from("group_messages")
        .select("*")
        .eq("group_id", groupId)
        .order("created_at", { ascending: false })
        .limit(50);

      if (error) throw error;

      let postRows = data || [];
      if (targetPostId && !postRows.some((post) => post.id === targetPostId)) {
        const { data: targetPost } = await supabase
          .from("group_messages")
          .select("*")
          .eq("id", targetPostId)
          .eq("group_id", groupId)
          .maybeSingle();
        if (targetPost) postRows = [targetPost, ...postRows];
      }

      if (postRows.length > 0) {
        const userIds = [...new Set(postRows.map(p => p.sender_id))];
        const { data: profiles } = await supabase
          .from("profiles")
          .select("user_id, username, full_name, display_name, avatar_url")
          .in("user_id", userIds);

        // Get comment counts from group_message_comments
        const postIds = postRows.map(p => p.id);
        const { data: commentCounts } = await supabase
          .from("group_message_comments")
          .select("message_id")
          .in("message_id", postIds);

        const countMap = new Map<string, number>();
        commentCounts?.forEach(c => {
          countMap.set(c.message_id, (countMap.get(c.message_id) || 0) + 1);
        });

        const studySetIds = [...new Set(postRows.map((post) => post.study_set_id).filter((id): id is string => !!id))];
        let sharedSetMap = new Map<string, { id: string; title: string; emoji: string | null; card_count: number }>();
        if (studySetIds.length > 0) {
          const [{ data: sharedSets }, { data: sharedCards }] = await Promise.all([
            supabase.from("study_sets").select("id, title, emoji").in("id", studySetIds),
            supabase.from("study_cards").select("set_id").in("set_id", studySetIds),
          ]);
          sharedSetMap = new Map((sharedSets || []).map((set) => [
            set.id,
            {
              ...set,
              card_count: (sharedCards || []).filter((card) => card.set_id === set.id).length,
            },
          ]));
        }

        const enriched = postRows.map(post => ({
          id: post.id,
          group_id: post.group_id,
          user_id: post.sender_id,
          content: post.content,
          image_url: (post as any).image_url || null,
          video_url: (post as any).video_url || null,
          file_url: (post as any).file_url || null,
          file_name: (post as any).file_name || null,
          study_set_id: post.study_set_id || null,
          study_set: post.study_set_id ? sharedSetMap.get(post.study_set_id) : undefined,
          is_pinned: (post as any).is_pinned || false,
          created_at: post.created_at,
          profile: profiles?.find(p => p.user_id === post.sender_id),
          comment_count: countMap.get(post.id) || 0
        }));
        setPosts(enriched);
      } else {
        setPosts([]);
      }

      if (user?.id) {
        const { error: readError } = await (supabase.rpc as any)("mark_study_group_posts_read", {
          _group_id: groupId,
        });
        if (readError) {
          console.warn("Kon Posts niet als gelezen markeren:", readError);
        } else {
          window.dispatchEvent(new Event("grutto-group-posts-read"));
        }
      }
    } catch (error) {
      console.error("Failed to load posts:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!targetPostId || loading) return;
    const target = document.getElementById("group-post-" + targetPostId);
    if (!target) return;

    target.scrollIntoView({ behavior: "smooth", block: "center" });
    target.classList.add("ring-2", "ring-primary", "ring-offset-2");
    const highlightTimeout = window.setTimeout(() => {
      target.classList.remove("ring-2", "ring-primary", "ring-offset-2");

      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete("groupId");
      nextParams.delete("postId");
      setSearchParams(nextParams, { replace: true });
    }, 2600);

    return () => window.clearTimeout(highlightTimeout);
  }, [targetPostId, loading, posts, searchParams, setSearchParams]);

  const loadComments = async (postId: string) => {
    const { data } = await supabase
      .from("group_message_comments")
      .select("*")
      .eq("message_id", postId)
      .order("created_at", { ascending: true });

    if (data && data.length > 0) {
      const userIds = [...new Set(data.map(c => c.user_id))];
      const { data: profiles } = await supabase
        .from("profiles")
        .select("user_id, username, full_name, display_name, avatar_url")
        .in("user_id", userIds);

      const enrichedComments = data.map(comment => ({
        ...comment,
        profile: profiles?.find(p => p.user_id === comment.user_id)
      }));

      setCommentsMap(prev => new Map(prev).set(postId, enrichedComments));
    } else {
      setCommentsMap(prev => new Map(prev).set(postId, []));
    }
  };

  const toggleComments = async (postId: string) => {
    const newExpanded = new Set(expandedComments);
    if (newExpanded.has(postId)) {
      newExpanded.delete(postId);
    } else {
      newExpanded.add(postId);
      if (!commentsMap.has(postId)) {
        await loadComments(postId);
      }
    }
    setExpandedComments(newExpanded);
  };

  const postComment = async (postId: string) => {
    if (!user) return;
    const content = newComments.get(postId)?.trim();
    if (!content) return;

    setPostingComment(postId);
    try {
      const { error } = await supabase
        .from("group_message_comments")
        .insert({
          message_id: postId,
          user_id: user.id,
          content,
        });

      if (error) throw error;

      setNewComments(prev => {
        const newMap = new Map(prev);
        newMap.delete(postId);
        return newMap;
      });
      
      await loadComments(postId);
      
      // Update comment count
      setPosts(prev => prev.map(p => 
        p.id === postId 
          ? { ...p, comment_count: (p.comment_count || 0) + 1 }
          : p
      ));

      toast.success("Reactie geplaatst");
    } catch (error) {
      console.error("Comment error:", error);
      toast.error("Kon reactie niet plaatsen");
    } finally {
      setPostingComment(null);
    }
  };

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast.error("Selecteer een afbeelding");
      return;
    }

    setSelectedImage(file);
    setSelectedVideo(null);
    setVideoPreview(null);
    setSelectedFile(null);
    const reader = new FileReader();
    reader.onload = (e) => setImagePreview(e.target?.result as string);
    reader.readAsDataURL(file);
  };

  const handleVideoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('video/')) {
      toast.error("Selecteer een video");
      return;
    }

    if (file.size > 100 * 1024 * 1024) {
      toast.error("Video mag maximaal 100MB zijn");
      return;
    }

    setSelectedVideo(file);
    setSelectedImage(null);
    setImagePreview(null);
    setSelectedFile(null);
    const url = URL.createObjectURL(file);
    setVideoPreview(url);
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 25 * 1024 * 1024) {
      toast.error("Bestand mag maximaal 25MB zijn");
      return;
    }

    setSelectedFile(file);
    setSelectedImage(null);
    setImagePreview(null);
    setSelectedVideo(null);
    setVideoPreview(null);
  };

  const clearAttachments = () => {
    setSelectedImage(null);
    setSelectedFile(null);
    setSelectedVideo(null);
    setImagePreview(null);
    setVideoPreview(null);
    if (imageInputRef.current) imageInputRef.current.value = '';
    if (videoInputRef.current) videoInputRef.current.value = '';
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const publishPost = async () => {
    if (!user || (!newContent.trim() && !selectedImage && !selectedVideo && !selectedFile)) {
      toast.error("Voeg tekst, een afbeelding, video of bestand toe");
      return;
    }

    setIsPublishing(true);
    try {
      let imageUrl: string | null = null;
      let videoUrl: string | null = null;
      let fileUrl: string | null = null;
      let fileName: string | null = null;

      // Upload image if selected
      if (selectedImage) {
        const filePath = `${user.id}/group-posts/${Date.now()}-${selectedImage.name}`;
        const { error: uploadError } = await supabase.storage
          .from('user-files')
          .upload(filePath, selectedImage);

        if (uploadError) throw uploadError;

        const { data: urlData } = supabase.storage
          .from('user-files')
          .getPublicUrl(filePath);

        imageUrl = urlData.publicUrl;
      }

      // Upload video if selected
      if (selectedVideo) {
        const filePath = `${user.id}/group-posts/videos/${Date.now()}-${selectedVideo.name}`;
        const { error: uploadError } = await supabase.storage
          .from('user-files')
          .upload(filePath, selectedVideo);

        if (uploadError) throw uploadError;

        const { data: urlData } = supabase.storage
          .from('user-files')
          .getPublicUrl(filePath);

        videoUrl = urlData.publicUrl;
      }

      // Upload file if selected
      if (selectedFile) {
        const filePath = `${user.id}/group-posts/${Date.now()}-${selectedFile.name}`;
        const { error: uploadError } = await supabase.storage
          .from('user-files')
          .upload(filePath, selectedFile);

        if (uploadError) throw uploadError;

        const { data: urlData } = supabase.storage
          .from('user-files')
          .getPublicUrl(filePath);

        fileUrl = urlData.publicUrl;
        fileName = selectedFile.name;
      }

      // Create post with image, video and file data
      const { data: postData, error } = await supabase
        .from("group_messages")
        .insert({
          group_id: groupId,
          sender_id: user.id,
          content: newContent.trim() || null,
          image_url: imageUrl,
          video_url: videoUrl,
          file_url: fileUrl,
          file_name: fileName,
        })
        .select()
        .single();

      if (error) throw error;

      await ensureStudyGroupPostNotifications({
        groupId,
        postId: postData.id,
        senderId: user.id,
      });

      // Handle @mentions - send notifications
      const mentions = extractMentions(newContent);
      if (mentions.length > 0) {
        // Get user IDs from usernames
        const { data: mentionedProfiles } = await supabase
          .from("profiles")
          .select("user_id, username")
          .in("username", mentions);

        // Get group name
        const { data: groupData } = await supabase
          .from("study_groups")
          .select("name")
          .eq("id", groupId)
          .single();

        // Send notifications
        for (const profile of mentionedProfiles || []) {
          if (profile.user_id !== user.id) {
            await supabase.from("notifications").insert({
              recipient_id: profile.user_id,
              sender_id: user.id,
              type: "mention",
              message: `heeft je genoemd in een gesprek in ${groupData?.name || 'een studiegroep'}`,
            });
          }
        }
      }

      toast.success("Post geplaatst!");
      setNewContent("");
      clearAttachments();
      loadPosts();
    } catch (error) {
      console.error("Publish error:", error);
      toast.error("Kon post niet plaatsen");
    } finally {
      setIsPublishing(false);
    }
  };

  const savePostEdit = async () => {
    if (!postToEdit || !editContent.trim()) return;

    setIsSavingEdit(true);
    try {
      await supabase
        .from("group_messages")
        .update({ content: editContent.trim() })
        .eq("id", postToEdit.id);

      toast.success("Post bijgewerkt");
      setPostToEdit(null);
      setEditContent("");
      loadPosts();
    } catch (error) {
      console.error("Edit error:", error);
      toast.error("Kon post niet bewerken");
    } finally {
      setIsSavingEdit(false);
    }
  };

  const togglePinPost = async (post: GroupPost) => {
    try {
      await supabase
        .from("group_messages")
        .update({ is_pinned: !post.is_pinned })
        .eq("id", post.id);

      toast.success(post.is_pinned ? "Post losgemaaktt" : "Post vastgezet");
      loadPosts();
    } catch (error) {
      console.error("Pin error:", error);
      toast.error("Kon post niet vastzetten");
    }
  };

  const deletePost = async () => {
    if (!postToDelete) return;

    try {
      const { error } = await supabase
        .from("group_messages")
        .delete()
        .eq("id", postToDelete.id);

      if (error) throw error;
      setPostToDelete(null);
      toast.success("Post verwijderd");
      loadPosts();
    } catch (error) {
      toast.error("Kon post niet verwijderen");
    }
  };

  const getInitials = (name: string) => {
    return name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
  };

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return "Zojuist";
    if (diffMins < 60) return `${diffMins}m`;
    if (diffHours < 24) return `${diffHours}u`;
    if (diffDays < 7) return `${diffDays}d`;
    return format(date, "d MMM", { locale: nl });
  };

  const isUserVerified = (userId: string) => verifiedUserIds.includes(userId);

  // Render a single post
  const renderPost = (post: GroupPost) => {
    const rawPostContent = post.content || "";
    const hasGradeShareMarker = rawPostContent.includes("[[GRUTTO_GRADE_SHARE_V1:");
    const hasGradeShareText = /^\\s*📊\\s*Gedeeld cijfer/im.test(rawPostContent);
    const readGradeField = (label: string) =>
      rawPostContent.match(new RegExp(`^${label}:\\\\s*(.+)import { useState, useEffect, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { ensureStudyGroupPostNotifications } from "@/lib/studyGroupNotifications";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { LinkifiedText, extractMentions } from "@/components/LinkifiedText";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { useVerifiedUsers } from "@/hooks/useVerifiedStatus";
import { PostReactions } from "./PostReactions";
import { PollCard } from "./PollCard";
import { CreatePollDialog } from "./CreatePollDialog";
import { 
  Image as ImageIcon, 
  FileText, 
  X, 
  Send,
  MoreHorizontal,
  Trash2,
  MessageCircle,
  ChevronDown,
  ChevronUp,
  BarChart3,
  Video,
  Edit,
  Pin,
  PinOff,
  Repeat2,
  BookOpen,
  ChevronRight
} from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";
import { nl } from "date-fns/locale";
import GradeSharePreview from "@/components/GradeSharePreview";
import { parseGradeShareMessage, stripGradeShareMetadata } from "@/lib/gradeShare";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";

interface GroupPost {
  id: string;
  group_id: string;
  user_id: string;
  content: string | null;
  image_url: string | null;
  video_url: string | null;
  file_url: string | null;
  file_name: string | null;
  study_set_id: string | null;
  study_set?: { id: string; title: string; emoji: string | null; card_count: number };
  is_pinned: boolean;
  created_at: string;
  profile?: {
    user_id: string;
    username: string;
    full_name: string;
    display_name: string | null;
    avatar_url: string | null;
  };
  comment_count?: number;
}

interface Comment {
  id: string;
  user_id: string;
  content: string;
  created_at: string;
  profile?: {
    user_id: string;
    username: string;
    full_name: string;
    display_name: string | null;
    avatar_url: string | null;
  };
}

interface Profile {
  user_id: string;
  username: string;
  full_name: string;
  display_name: string | null;
  avatar_url: string | null;
}

interface Poll {
  id: string;
  question: string;
  created_at: string;
  created_by: string;
  group_id: string;
  options: any[];
}

interface GroupPostsProps {
  groupId: string;
  isPublicGroup?: boolean;
  isAdmin?: boolean;
}

export function GroupPosts({ groupId, isPublicGroup = false, isAdmin = true }: GroupPostsProps) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const targetPostId = searchParams.get("postId");
  const { verifiedUserIds } = useVerifiedUsers();
  const [posts, setPosts] = useState<GroupPost[]>([]);
  const [loading, setLoading] = useState(true);

  // New post state
  const [newContent, setNewContent] = useState("");
  const [selectedImage, setSelectedImage] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [selectedVideo, setSelectedVideo] = useState<File | null>(null);
  const [videoPreview, setVideoPreview] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isPublishing, setIsPublishing] = useState(false);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Delete state
  const [postToDelete, setPostToDelete] = useState<GroupPost | null>(null);

  // Edit state
  const [postToEdit, setPostToEdit] = useState<GroupPost | null>(null);
  const [editContent, setEditContent] = useState("");
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // User profile for the composer
  const [myProfile, setMyProfile] = useState<Profile | null>(null);

  // Comments state
  const [expandedComments, setExpandedComments] = useState<Set<string>>(new Set());
  const [commentsMap, setCommentsMap] = useState<Map<string, Comment[]>>(new Map());
  const [newComments, setNewComments] = useState<Map<string, string>>(new Map());
  const [postingComment, setPostingComment] = useState<string | null>(null);

  // Polls state
  const [polls, setPolls] = useState<Poll[]>([]);
  const [showPollDialog, setShowPollDialog] = useState(false);

  useEffect(() => {
    loadPosts();
    loadPolls();
    loadMyProfile();

    const channel = supabase
      .channel(`group-posts-${groupId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "group_messages",
          filter: `group_id=eq.${groupId}`,
        },
        () => loadPosts()
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "polls",
          filter: `group_id=eq.${groupId}`,
        },
        () => {
          loadPolls();
          loadPosts();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [groupId, user?.id]);

  // Handle Ctrl+V paste for images
  useEffect(() => {
    const handlePaste = async (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;

      for (const item of items) {
        if (item.type.startsWith('image/')) {
          e.preventDefault();
          const file = item.getAsFile();
          if (file) {
            setSelectedImage(file);
            setSelectedFile(null);
            const reader = new FileReader();
            reader.onload = (ev) => setImagePreview(ev.target?.result as string);
            reader.readAsDataURL(file);
            toast.success("Afbeelding geplakt");
          }
          break;
        }
      }
    };

    document.addEventListener('paste', handlePaste);
    return () => document.removeEventListener('paste', handlePaste);
  }, []);

  const loadMyProfile = async () => {
    if (!user) return;
    const { data } = await supabase
      .from("profiles")
      .select("user_id, username, full_name, display_name, avatar_url")
      .eq("user_id", user.id)
      .single();
    if (data) setMyProfile(data);
  };

  const loadPolls = async () => {
    try {
      const { data: pollsData } = await supabase
        .from("polls")
        .select("id, question, created_at, created_by, group_id")
        .eq("group_id", groupId)
        .order("created_at", { ascending: false });

      if (!pollsData || pollsData.length === 0) {
        setPolls([]);
        return;
      }

      // Load options and votes for each poll
      const pollIds = pollsData.map(p => p.id);
      const { data: optionsData } = await supabase
        .from("poll_options")
        .select("id, poll_id, option_text, sort_order")
        .in("poll_id", pollIds);

      const { data: votesData } = await supabase
        .from("poll_votes")
        .select("id, poll_id, option_id, user_id")
        .in("poll_id", pollIds);

      // Get voter profiles
      const voterIds = [...new Set(votesData?.map(v => v.user_id) || [])];
      const { data: voterProfiles } = voterIds.length > 0 ? await supabase
        .from("profiles")
        .select("user_id, avatar_url, full_name")
        .in("user_id", voterIds) : { data: [] };

      const enrichedPolls = pollsData.map(poll => ({
        ...poll,
        group_id: poll.group_id,
        options: (optionsData || [])
          .filter(o => o.poll_id === poll.id)
          .map(opt => ({
            ...opt,
            votes: (votesData || [])
              .filter(v => v.option_id === opt.id)
              .map(vote => ({
                ...vote,
                profile: voterProfiles?.find(p => p.user_id === vote.user_id)
              }))
          }))
      }));

      setPolls(enrichedPolls);
    } catch (error) {
      console.error("Failed to load polls:", error);
    }
  };

  const loadPosts = async () => {
    try {
      const { data, error } = await supabase
        .from("group_messages")
        .select("*")
        .eq("group_id", groupId)
        .order("created_at", { ascending: false })
        .limit(50);

      if (error) throw error;

      let postRows = data || [];
      if (targetPostId && !postRows.some((post) => post.id === targetPostId)) {
        const { data: targetPost } = await supabase
          .from("group_messages")
          .select("*")
          .eq("id", targetPostId)
          .eq("group_id", groupId)
          .maybeSingle();
        if (targetPost) postRows = [targetPost, ...postRows];
      }

      if (postRows.length > 0) {
        const userIds = [...new Set(postRows.map(p => p.sender_id))];
        const { data: profiles } = await supabase
          .from("profiles")
          .select("user_id, username, full_name, display_name, avatar_url")
          .in("user_id", userIds);

        // Get comment counts from group_message_comments
        const postIds = postRows.map(p => p.id);
        const { data: commentCounts } = await supabase
          .from("group_message_comments")
          .select("message_id")
          .in("message_id", postIds);

        const countMap = new Map<string, number>();
        commentCounts?.forEach(c => {
          countMap.set(c.message_id, (countMap.get(c.message_id) || 0) + 1);
        });

        const studySetIds = [...new Set(postRows.map((post) => post.study_set_id).filter((id): id is string => !!id))];
        let sharedSetMap = new Map<string, { id: string; title: string; emoji: string | null; card_count: number }>();
        if (studySetIds.length > 0) {
          const [{ data: sharedSets }, { data: sharedCards }] = await Promise.all([
            supabase.from("study_sets").select("id, title, emoji").in("id", studySetIds),
            supabase.from("study_cards").select("set_id").in("set_id", studySetIds),
          ]);
          sharedSetMap = new Map((sharedSets || []).map((set) => [
            set.id,
            {
              ...set,
              card_count: (sharedCards || []).filter((card) => card.set_id === set.id).length,
            },
          ]));
        }

        const enriched = postRows.map(post => ({
          id: post.id,
          group_id: post.group_id,
          user_id: post.sender_id,
          content: post.content,
          image_url: (post as any).image_url || null,
          video_url: (post as any).video_url || null,
          file_url: (post as any).file_url || null,
          file_name: (post as any).file_name || null,
          study_set_id: post.study_set_id || null,
          study_set: post.study_set_id ? sharedSetMap.get(post.study_set_id) : undefined,
          is_pinned: (post as any).is_pinned || false,
          created_at: post.created_at,
          profile: profiles?.find(p => p.user_id === post.sender_id),
          comment_count: countMap.get(post.id) || 0
        }));
        setPosts(enriched);
      } else {
        setPosts([]);
      }

      if (user?.id) {
        const { error: readError } = await (supabase.rpc as any)("mark_study_group_posts_read", {
          _group_id: groupId,
        });
        if (readError) {
          console.warn("Kon Posts niet als gelezen markeren:", readError);
        } else {
          window.dispatchEvent(new Event("grutto-group-posts-read"));
        }
      }
    } catch (error) {
      console.error("Failed to load posts:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!targetPostId || loading) return;
    const target = document.getElementById("group-post-" + targetPostId);
    if (!target) return;

    target.scrollIntoView({ behavior: "smooth", block: "center" });
    target.classList.add("ring-2", "ring-primary", "ring-offset-2");
    const highlightTimeout = window.setTimeout(() => {
      target.classList.remove("ring-2", "ring-primary", "ring-offset-2");

      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete("groupId");
      nextParams.delete("postId");
      setSearchParams(nextParams, { replace: true });
    }, 2600);

    return () => window.clearTimeout(highlightTimeout);
  }, [targetPostId, loading, posts, searchParams, setSearchParams]);

  const loadComments = async (postId: string) => {
    const { data } = await supabase
      .from("group_message_comments")
      .select("*")
      .eq("message_id", postId)
      .order("created_at", { ascending: true });

    if (data && data.length > 0) {
      const userIds = [...new Set(data.map(c => c.user_id))];
      const { data: profiles } = await supabase
        .from("profiles")
        .select("user_id, username, full_name, display_name, avatar_url")
        .in("user_id", userIds);

      const enrichedComments = data.map(comment => ({
        ...comment,
        profile: profiles?.find(p => p.user_id === comment.user_id)
      }));

      setCommentsMap(prev => new Map(prev).set(postId, enrichedComments));
    } else {
      setCommentsMap(prev => new Map(prev).set(postId, []));
    }
  };

  const toggleComments = async (postId: string) => {
    const newExpanded = new Set(expandedComments);
    if (newExpanded.has(postId)) {
      newExpanded.delete(postId);
    } else {
      newExpanded.add(postId);
      if (!commentsMap.has(postId)) {
        await loadComments(postId);
      }
    }
    setExpandedComments(newExpanded);
  };

  const postComment = async (postId: string) => {
    if (!user) return;
    const content = newComments.get(postId)?.trim();
    if (!content) return;

    setPostingComment(postId);
    try {
      const { error } = await supabase
        .from("group_message_comments")
        .insert({
          message_id: postId,
          user_id: user.id,
          content,
        });

      if (error) throw error;

      setNewComments(prev => {
        const newMap = new Map(prev);
        newMap.delete(postId);
        return newMap;
      });
      
      await loadComments(postId);
      
      // Update comment count
      setPosts(prev => prev.map(p => 
        p.id === postId 
          ? { ...p, comment_count: (p.comment_count || 0) + 1 }
          : p
      ));

      toast.success("Reactie geplaatst");
    } catch (error) {
      console.error("Comment error:", error);
      toast.error("Kon reactie niet plaatsen");
    } finally {
      setPostingComment(null);
    }
  };

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast.error("Selecteer een afbeelding");
      return;
    }

    setSelectedImage(file);
    setSelectedVideo(null);
    setVideoPreview(null);
    setSelectedFile(null);
    const reader = new FileReader();
    reader.onload = (e) => setImagePreview(e.target?.result as string);
    reader.readAsDataURL(file);
  };

  const handleVideoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('video/')) {
      toast.error("Selecteer een video");
      return;
    }

    if (file.size > 100 * 1024 * 1024) {
      toast.error("Video mag maximaal 100MB zijn");
      return;
    }

    setSelectedVideo(file);
    setSelectedImage(null);
    setImagePreview(null);
    setSelectedFile(null);
    const url = URL.createObjectURL(file);
    setVideoPreview(url);
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 25 * 1024 * 1024) {
      toast.error("Bestand mag maximaal 25MB zijn");
      return;
    }

    setSelectedFile(file);
    setSelectedImage(null);
    setImagePreview(null);
    setSelectedVideo(null);
    setVideoPreview(null);
  };

  const clearAttachments = () => {
    setSelectedImage(null);
    setSelectedFile(null);
    setSelectedVideo(null);
    setImagePreview(null);
    setVideoPreview(null);
    if (imageInputRef.current) imageInputRef.current.value = '';
    if (videoInputRef.current) videoInputRef.current.value = '';
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const publishPost = async () => {
    if (!user || (!newContent.trim() && !selectedImage && !selectedVideo && !selectedFile)) {
      toast.error("Voeg tekst, een afbeelding, video of bestand toe");
      return;
    }

    setIsPublishing(true);
    try {
      let imageUrl: string | null = null;
      let videoUrl: string | null = null;
      let fileUrl: string | null = null;
      let fileName: string | null = null;

      // Upload image if selected
      if (selectedImage) {
        const filePath = `${user.id}/group-posts/${Date.now()}-${selectedImage.name}`;
        const { error: uploadError } = await supabase.storage
          .from('user-files')
          .upload(filePath, selectedImage);

        if (uploadError) throw uploadError;

        const { data: urlData } = supabase.storage
          .from('user-files')
          .getPublicUrl(filePath);

        imageUrl = urlData.publicUrl;
      }

      // Upload video if selected
      if (selectedVideo) {
        const filePath = `${user.id}/group-posts/videos/${Date.now()}-${selectedVideo.name}`;
        const { error: uploadError } = await supabase.storage
          .from('user-files')
          .upload(filePath, selectedVideo);

        if (uploadError) throw uploadError;

        const { data: urlData } = supabase.storage
          .from('user-files')
          .getPublicUrl(filePath);

        videoUrl = urlData.publicUrl;
      }

      // Upload file if selected
      if (selectedFile) {
        const filePath = `${user.id}/group-posts/${Date.now()}-${selectedFile.name}`;
        const { error: uploadError } = await supabase.storage
          .from('user-files')
          .upload(filePath, selectedFile);

        if (uploadError) throw uploadError;

        const { data: urlData } = supabase.storage
          .from('user-files')
          .getPublicUrl(filePath);

        fileUrl = urlData.publicUrl;
        fileName = selectedFile.name;
      }

      // Create post with image, video and file data
      const { data: postData, error } = await supabase
        .from("group_messages")
        .insert({
          group_id: groupId,
          sender_id: user.id,
          content: newContent.trim() || null,
          image_url: imageUrl,
          video_url: videoUrl,
          file_url: fileUrl,
          file_name: fileName,
        })
        .select()
        .single();

      if (error) throw error;

      await ensureStudyGroupPostNotifications({
        groupId,
        postId: postData.id,
        senderId: user.id,
      });

      // Handle @mentions - send notifications
      const mentions = extractMentions(newContent);
      if (mentions.length > 0) {
        // Get user IDs from usernames
        const { data: mentionedProfiles } = await supabase
          .from("profiles")
          .select("user_id, username")
          .in("username", mentions);

        // Get group name
        const { data: groupData } = await supabase
          .from("study_groups")
          .select("name")
          .eq("id", groupId)
          .single();

        // Send notifications
        for (const profile of mentionedProfiles || []) {
          if (profile.user_id !== user.id) {
            await supabase.from("notifications").insert({
              recipient_id: profile.user_id,
              sender_id: user.id,
              type: "mention",
              message: `heeft je genoemd in een gesprek in ${groupData?.name || 'een studiegroep'}`,
            });
          }
        }
      }

      toast.success("Post geplaatst!");
      setNewContent("");
      clearAttachments();
      loadPosts();
    } catch (error) {
      console.error("Publish error:", error);
      toast.error("Kon post niet plaatsen");
    } finally {
      setIsPublishing(false);
    }
  };

  const savePostEdit = async () => {
    if (!postToEdit || !editContent.trim()) return;

    setIsSavingEdit(true);
    try {
      await supabase
        .from("group_messages")
        .update({ content: editContent.trim() })
        .eq("id", postToEdit.id);

      toast.success("Post bijgewerkt");
      setPostToEdit(null);
      setEditContent("");
      loadPosts();
    } catch (error) {
      console.error("Edit error:", error);
      toast.error("Kon post niet bewerken");
    } finally {
      setIsSavingEdit(false);
    }
  };

  const togglePinPost = async (post: GroupPost) => {
    try {
      await supabase
        .from("group_messages")
        .update({ is_pinned: !post.is_pinned })
        .eq("id", post.id);

      toast.success(post.is_pinned ? "Post losgemaaktt" : "Post vastgezet");
      loadPosts();
    } catch (error) {
      console.error("Pin error:", error);
      toast.error("Kon post niet vastzetten");
    }
  };

  const deletePost = async () => {
    if (!postToDelete) return;

    try {
      const { error } = await supabase
        .from("group_messages")
        .delete()
        .eq("id", postToDelete.id);

      if (error) throw error;
      setPostToDelete(null);
      toast.success("Post verwijderd");
      loadPosts();
    } catch (error) {
      toast.error("Kon post niet verwijderen");
    }
  };

  const getInitials = (name: string) => {
    return name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
  };

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return "Zojuist";
    if (diffMins < 60) return `${diffMins}m`;
    if (diffHours < 24) return `${diffHours}u`;
    if (diffDays < 7) return `${diffDays}d`;
    return format(date, "d MMM", { locale: nl });
  };

  const isUserVerified = (userId: string) => verifiedUserIds.includes(userId);

  // Render a single post
, "im"))?.[1]?.trim();
    const rawWeight = readGradeField("Weging");
    const fallbackGrade = hasGradeShareText ? {
      course: readGradeField("Vak"),
      grade: readGradeField("Cijfer"),
      subtitle: readGradeField("Onderdeel"),
      date: readGradeField("Datum"),
      weight: rawWeight?.replace(/x$/i, "").trim(),
      pta: /^PTA$/im.test(rawPostContent),
    } : null;
    // A readable fallback means even an older or partially malformed
    // serialized share becomes an interactive grade card, never raw metadata.
    const sharedGrade = parseGradeShareMessage(rawPostContent) || fallbackGrade;
    const visibleContent = sharedGrade || hasGradeShareMarker
      ? ""
      : stripGradeShareMetadata(rawPostContent);
    return (
    <>
      {/* Header */}
      <div className="flex items-start justify-between mb-3">
        <button
          onClick={() => post.profile?.username && navigate(`/profiel/${post.profile.username}`)}
          className="flex items-center gap-3 hover:opacity-80 transition-opacity"
        >
          <Avatar className="w-15 h-15 bg-background" style={{ width: '3.75rem', height: '3.75rem' }}>
            {post.profile?.avatar_url && <AvatarImage src={post.profile.avatar_url} className="object-cover" />}
            <AvatarFallback className="bg-background text-foreground">
              {getInitials(post.profile?.display_name || post.profile?.full_name || "?")}
            </AvatarFallback>
          </Avatar>
          <div className="text-left">
            <p className="font-semibold flex items-center">
              {post.profile?.display_name || post.profile?.full_name}
              {post.profile?.user_id && isUserVerified(post.profile.user_id) && (
                <VerifiedBadge />
              )}
            </p>
            <p className="text-sm text-muted-foreground">
              @{post.profile?.username} • {formatDate(post.created_at)}
            </p>
          </div>
        </button>

        {/* Actions dropdown for post owner or admin */}
        {(post.user_id === user?.id || isAdmin) && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="rounded-full h-8 w-8">
                <MoreHorizontal className="w-4 h-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {post.user_id === user?.id && (
                <DropdownMenuItem onClick={() => {
                  setPostToEdit(post);
                  setEditContent(post.content || "");
                }}>
                  <Edit className="w-4 h-4 mr-2" />
                  Bewerken
                </DropdownMenuItem>
              )}
              {isAdmin && (
                <DropdownMenuItem onClick={() => togglePinPost(post)}>
                  {post.is_pinned ? (
                    <>
                      <PinOff className="w-4 h-4 mr-2" />
                      Losmaken
                    </>
                  ) : (
                    <>
                      <Pin className="w-4 h-4 mr-2" />
                      Vastzetten
                    </>
                  )}
                </DropdownMenuItem>
              )}
              {post.user_id === user?.id && (
                <DropdownMenuItem
                  onClick={() => setPostToDelete(post)}
                  className="text-destructive"
                >
                  <Trash2 className="w-4 h-4 mr-2" />
                  Verwijderen
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      {/* Content */}
      {sharedGrade ? (
        <GradeSharePreview grade={sharedGrade} tone="notification" className="mb-3" />
      ) : hasGradeShareMarker ? (
        <div className="mb-3 rounded-xl border bg-secondary/40 p-4 text-sm">
          <p className="font-semibold">Gedeeld cijfer</p>
          <p className="mt-1 text-muted-foreground">Gedeeld cijfer</p>
        </div>
      ) : visibleContent ? (
        <p className="text-foreground whitespace-pre-wrap mb-3">
          <LinkifiedText text={visibleContent} />
        </p>
      ) : null}

      {/* Shared Live study set */}
      {post.study_set && (
        <button
          type="button"
          onClick={() => navigate("/studieset/" + post.study_set!.id)}
          className="mb-3 flex w-full items-center gap-3 rounded-xl border bg-secondary/40 p-4 text-left transition-colors hover:bg-secondary/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={"Open Live-studieset " + post.study_set.title}
        >
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <BookOpen className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">
              {post.study_set.emoji || "📚"} {post.study_set.title}
            </p>
            <p className="text-xs text-muted-foreground">
              Live-flashcards · {post.study_set.card_count} kaarten · Openen in Grutto
            </p>
          </div>
          <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
        </button>
      )}

      {/* Image */}
      {post.image_url && (
        <img
          src={post.image_url}
          alt="Post"
          className="rounded-xl max-h-96 w-full object-cover mb-3"
        />
      )}

      {/* Video */}
      {post.video_url && (
        <video
          src={post.video_url}
          controls
          className="rounded-xl max-h-96 w-full mb-3"
        />
      )}

      {/* File */}
      {post.file_url && post.file_name && (
        <a
          href={post.file_url}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-3 p-3 rounded-xl bg-muted hover:bg-muted/80 transition-colors mb-3"
        >
          <FileText className="w-5 h-5 text-primary" />
          <span className="flex-1 truncate">{post.file_name}</span>
        </a>
      )}

      {/* Reactions Section */}
      <div className="mt-3">
        <PostReactions messageId={post.id} />
      </div>

      {/* Comments Section */}
      <div className="mt-4 pt-3 border-t">
        <button
          onClick={() => toggleComments(post.id)}
          className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <MessageCircle className="w-4 h-4" />
          <span>{post.comment_count || 0} opmerkingen</span>
          {expandedComments.has(post.id) ? (
            <ChevronUp className="w-4 h-4" />
          ) : (
            <ChevronDown className="w-4 h-4" />
          )}
        </button>

        {expandedComments.has(post.id) && (
          <div className="mt-3 space-y-3">
            {/* Comment input */}
            {user && (
              <div className="flex items-start gap-2">
                <Avatar className="w-10 h-10 bg-background">
                  {myProfile?.avatar_url && <AvatarImage src={myProfile.avatar_url} className="object-cover" />}
                  <AvatarFallback className="text-xs bg-background text-foreground">
                    {myProfile ? getInitials(myProfile.display_name || myProfile.full_name) : "?"}
                  </AvatarFallback>
                </Avatar>
                <div className="flex-1 flex gap-2">
                  <Input
                    placeholder="Schrijf een reactie... 😊"
                    value={newComments.get(post.id) || ""}
                    onChange={(e) => setNewComments(prev => new Map(prev).set(post.id, e.target.value))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        postComment(post.id);
                      }
                    }}
                    className="flex-1 h-9 rounded-full text-sm"
                  />
                  <Button
                    size="sm"
                    className="rounded-full h-9 w-9 p-0"
                    disabled={postingComment === post.id || !newComments.get(post.id)?.trim()}
                    onClick={() => postComment(post.id)}
                  >
                    {postingComment === post.id ? (
                      <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                  </Button>
                </div>
              </div>
            )}

            {/* Comments list */}
            {commentsMap.get(post.id)?.map((comment) => (
              <div key={comment.id} className="flex items-start gap-2">
                <Avatar 
                  className="w-10 h-10 cursor-pointer bg-background"
                  onClick={() => comment.profile?.username && navigate(`/profiel/${comment.profile.username}`)}
                >
                  {comment.profile?.avatar_url && <AvatarImage src={comment.profile.avatar_url} className="object-cover" />}
                  <AvatarFallback className="text-xs bg-background text-foreground">
                    {getInitials(comment.profile?.display_name || comment.profile?.full_name || "?")}
                  </AvatarFallback>
                </Avatar>
                <div className="flex-1 bg-muted rounded-2xl px-3 py-2">
                  <p 
                    className="text-sm font-medium cursor-pointer hover:underline flex items-center"
                    onClick={() => comment.profile?.username && navigate(`/profiel/${comment.profile.username}`)}
                  >
                    {comment.profile?.display_name || comment.profile?.full_name}
                    {comment.profile?.user_id && isUserVerified(comment.profile.user_id) && (
                      <VerifiedBadge className="w-4 h-4" />
                    )}
                  </p>
                  <p className="text-sm">
                    <LinkifiedText text={comment.content} />
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {formatDate(comment.created_at)}
                  </p>
                </div>
              </div>
            ))}

            {commentsMap.get(post.id)?.length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-2">
                Nog geen reacties. Wees de eerste!
              </p>
            )}
          </div>
        )}
      </div>
    </>
    );
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    );
  }

  // Determine if user can post (for public groups: only admins, for private groups: everyone)
  const canPost = !isPublicGroup || isAdmin;

  return (
    <div className="space-y-4 max-w-[80%] mx-auto">
      {/* Create Post - only show if user can post */}
      {user && canPost && (
        <Card>
          <CardContent className="p-4">
            <div className="flex gap-3">
              <Avatar className="w-15 h-15 bg-background" style={{ width: '3.75rem', height: '3.75rem' }}>
                <AvatarImage src={myProfile?.avatar_url || undefined} className="object-cover" />
                <AvatarFallback className="bg-muted text-foreground">
                  {myProfile ? getInitials(myProfile.display_name || myProfile.full_name) : "?"}
                </AvatarFallback>
              </Avatar>
              <div className="flex-1">
                <Textarea
                  placeholder="Deel iets met de groep... (Ctrl+V om afbeelding te plakken)"
                  value={newContent}
                  onChange={(e) => setNewContent(e.target.value)}
                  className="min-h-[80px] resize-none border-none shadow-none focus-visible:ring-0 p-0 text-base"
                />

                {/* Image Preview */}
                {imagePreview && (
                  <div className="relative mt-3">
                    <img
                      src={imagePreview}
                      alt="Preview"
                      className="rounded-xl max-h-64 object-cover"
                    />
                    <Button
                      variant="secondary"
                      size="icon"
                      className="absolute top-2 right-2 rounded-full h-8 w-8"
                      onClick={clearAttachments}
                    >
                      <X className="w-4 h-4" />
                    </Button>
                  </div>
                )}

                {/* Video Preview */}
                {videoPreview && (
                  <div className="relative mt-3">
                    <video
                      src={videoPreview}
                      controls
                      className="rounded-xl max-h-64 w-full"
                    />
                    <Button
                      variant="secondary"
                      size="icon"
                      className="absolute top-2 right-2 rounded-full h-8 w-8"
                      onClick={clearAttachments}
                    >
                      <X className="w-4 h-4" />
                    </Button>
                  </div>
                )}

                {/* File Preview */}
                {selectedFile && (
                  <div className="mt-3 flex items-center gap-2 p-3 rounded-xl bg-muted">
                    <FileText className="w-5 h-5 text-muted-foreground" />
                    <span className="flex-1 truncate text-sm">{selectedFile.name}</span>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6 rounded-full"
                      onClick={clearAttachments}
                    >
                      <X className="w-4 h-4" />
                    </Button>
                  </div>
                )}

                {/* Actions */}
                <div className="flex items-center justify-between mt-3 pt-3 border-t">
                  <div className="flex items-center gap-2">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="rounded-full h-9 w-9"
                      onClick={() => imageInputRef.current?.click()}
                      title="Afbeelding toevoegen"
                    >
                      <ImageIcon className="w-5 h-5 text-primary" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="rounded-full h-9 w-9"
                      onClick={() => videoInputRef.current?.click()}
                      title="Video toevoegen"
                    >
                      <Video className="w-5 h-5 text-primary" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="rounded-full h-9 w-9"
                      onClick={() => fileInputRef.current?.click()}
                      title="Bestand toevoegen"
                    >
                      <FileText className="w-5 h-5 text-primary" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="rounded-full h-9 w-9"
                      onClick={() => setShowPollDialog(true)}
                      title="Poll aanmaken"
                    >
                      <BarChart3 className="w-5 h-5 text-primary" />
                    </Button>
                    <input
                      ref={imageInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleImageSelect}
                      className="hidden"
                    />
                    <input
                      ref={videoInputRef}
                      type="file"
                      accept="video/*"
                      onChange={handleVideoSelect}
                      className="hidden"
                    />
                    <input
                      ref={fileInputRef}
                      type="file"
                      onChange={handleFileSelect}
                      className="hidden"
                    />
                  </div>
                  <Button
                    onClick={publishPost}
                    disabled={isPublishing || (!newContent.trim() && !selectedImage && !selectedVideo && !selectedFile)}
                    className="rounded-full gap-2"
                  >
                    {isPublishing ? (
                      <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                    Publiceren
                  </Button>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Poll Creation Dialog */}
      <CreatePollDialog
        groupId={groupId}
        open={showPollDialog}
        onOpenChange={setShowPollDialog}
        onPollCreated={loadPolls}
      />

      {/* Polls */}
      {polls.map((poll) => (
        <PollCard key={poll.id} poll={poll} onVote={loadPolls} isAdmin={isAdmin} />
      ))}

      {/* Posts Feed */}
      {posts.length === 0 && polls.length === 0 ? (
        <div className="text-center py-8 text-muted-foreground">
          <MessageCircle className="w-10 h-10 mx-auto mb-3 opacity-50" />
          <p className="text-sm">Nog geen posts in deze groep</p>
          <p className="text-xs">Wees de eerste die iets deelt!</p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Pinned posts first */}
          {posts.filter(p => p.is_pinned).map((post) => (
            <Card id={`group-post-${post.id}`} key={post.id} className="overflow-hidden border-primary/50 transition-shadow">
              <CardContent className="p-4">
                {/* Pinned indicator */}
                <div className="flex items-center gap-1 text-xs text-primary mb-2">
                  <Pin className="w-3 h-3" />
                  <span>Vastgezet</span>
                </div>
                {renderPost(post)}
              </CardContent>
            </Card>
          ))}
          {/* Regular posts */}
          {posts.filter(p => !p.is_pinned).map((post) => (
            <Card id={`group-post-${post.id}`} key={post.id} className="overflow-hidden transition-shadow">
              <CardContent className="p-4">
                {renderPost(post)}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Delete Confirmation */}
      <AlertDialog open={!!postToDelete} onOpenChange={() => setPostToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Post verwijderen?</AlertDialogTitle>
            <AlertDialogDescription>
              Deze actie kan niet ongedaan worden gemaakt.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuleren</AlertDialogCancel>
            <AlertDialogAction
              onClick={deletePost}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Verwijderen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Edit Dialog */}
      <Dialog open={!!postToEdit} onOpenChange={() => setPostToEdit(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Post bewerken</DialogTitle>
          </DialogHeader>
          <Textarea
            value={editContent}
            onChange={(e) => setEditContent(e.target.value)}
            placeholder="Wat wil je delen?"
            className="min-h-[100px]"
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setPostToEdit(null)}>
              Annuleren
            </Button>
            <Button onClick={savePostEdit} disabled={isSavingEdit || !editContent.trim()}>
              {isSavingEdit ? "Opslaan..." : "Opslaan"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
