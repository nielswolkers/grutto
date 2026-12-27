import { useState, useEffect, useRef } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { LinkifiedText } from "@/components/LinkifiedText";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { CommunityCard } from "@/components/communities/CommunityCard";
import { useVerifiedUsers, useVerifiedGroups } from "@/hooks/useVerifiedStatus";
import {
  Search, 
  Image as ImageIcon, 
  FileText, 
  X, 
  User, 
  Users, 
  Send,
  MoreHorizontal,
  Trash2,
  MessageCircle,
  ChevronDown,
  ChevronUp,
  Lock
} from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";
import { nl } from "date-fns/locale";
import { PageTitle } from "@/components/PageTitle";
import { ExpandableSearch } from "@/components/ExpandableSearch";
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

interface Publication {
  id: string;
  user_id: string;
  content: string | null;
  image_url: string | null;
  video_url: string | null;
  file_url: string | null;
  file_name: string | null;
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

interface StudyGroup {
  id: string;
  name: string;
  avatar_url: string | null;
  banner_url: string | null;
  bio: string | null;
  owner_id: string;
  is_public?: boolean;
  member_count?: number;
}

type SearchResultType = 
  | { type: 'profile'; data: Profile }
  | { type: 'group'; data: StudyGroup };

export default function Ontdekken() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { verifiedUserIds } = useVerifiedUsers();
  const { verifiedGroupIds } = useVerifiedGroups();
  const [activeView, setActiveView] = useState<"mijn" | "ontdekken">(() => (location.state as any)?.activeView === "ontdekken" ? "ontdekken" : "mijn");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchExpanded, setSearchExpanded] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchResultType[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [publications, setPublications] = useState<Publication[]>([]);
  const [loading, setLoading] = useState(true);

  // New publication state
  const [newContent, setNewContent] = useState("");
  const [selectedImage, setSelectedImage] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedVideo, setSelectedVideo] = useState<File | null>(null);
  const [videoPreview, setVideoPreview] = useState<string | null>(null);
  const [isPublishing, setIsPublishing] = useState(false);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);

  // Delete state
  const [publicationToDelete, setPublicationToDelete] = useState<Publication | null>(null);

  // User profile for the composer
  const [myProfile, setMyProfile] = useState<Profile | null>(null);

  // Comments state
  const [expandedComments, setExpandedComments] = useState<Set<string>>(new Set());
  const [commentsMap, setCommentsMap] = useState<Map<string, Comment[]>>(new Map());
  const [newComments, setNewComments] = useState<Map<string, string>>(new Map());
  const [postingComment, setPostingComment] = useState<string | null>(null);

  // Group membership check
  const [myGroupIds, setMyGroupIds] = useState<Set<string>>(new Set());
  const [myGroups, setMyGroups] = useState<StudyGroup[]>([]);
  const [publicGroups, setPublicGroups] = useState<StudyGroup[]>([]);
  const [adminGroupIds, setAdminGroupIds] = useState<Set<string>>(new Set());
  const [pendingOpenCommunityId, setPendingOpenCommunityId] = useState<string | null>(
    (location.state as any)?.openCommunityId || null
  );

  const isUserVerified = (userId: string) => verifiedUserIds.includes(userId);
  const isGroupVerified = (groupId: string) => verifiedGroupIds.includes(groupId);

  useEffect(() => {
    loadMyGroups();
    loadPublicGroups();
  }, [user]);

  // Handle navigation with openCommunityId state - redirect to community page
  useEffect(() => {
    if (pendingOpenCommunityId) {
      navigate(`/community/${pendingOpenCommunityId}`, { replace: true });
      setPendingOpenCommunityId(null);
    }
  }, [pendingOpenCommunityId, navigate]);

  const loadMyGroups = async () => {
    if (!user) return;
    
    // Get groups where user is owner (only public ones for this view)
    const { data: ownedGroups } = await supabase
      .from("study_groups")
      .select("id, name, avatar_url, banner_url, bio, owner_id, is_public")
      .eq("owner_id", user.id)
      .eq("is_public", true);

    // Get groups where user is a member (accepted)
    const { data: memberGroups } = await supabase
      .from("group_members")
      .select("group_id")
      .eq("user_id", user.id)
      .eq("status", "accepted");

    // Get groups where user is admin
    const { data: adminGroups } = await supabase
      .from("group_admins")
      .select("group_id")
      .eq("user_id", user.id);

    const ids = new Set<string>();
    const adminIds = new Set<string>();
    
    ownedGroups?.forEach(g => {
      ids.add(g.id);
      adminIds.add(g.id); // Owners are also admins
    });
    memberGroups?.forEach(m => ids.add(m.group_id));
    adminGroups?.forEach(a => {
      ids.add(a.group_id);
      adminIds.add(a.group_id);
    });
    
    setMyGroupIds(ids);
    setAdminGroupIds(adminIds);
    
    // Load full details for PUBLIC groups only (private groups stay in Studie page)
    const allGroupIds = Array.from(ids);
    if (allGroupIds.length > 0) {
      const { data: allGroupsData } = await supabase
        .from("study_groups")
        .select("id, name, avatar_url, banner_url, bio, owner_id, is_public")
        .in("id", allGroupIds)
        .eq("is_public", true); // Only public communities
      
      // Get member counts
      const enrichedGroups: StudyGroup[] = [];
      for (const group of allGroupsData || []) {
        const { count } = await supabase
          .from("group_members")
          .select("*", { count: 'exact', head: true })
          .eq("group_id", group.id)
          .eq("status", "accepted");
        
        enrichedGroups.push({
          ...group,
          banner_url: group.banner_url || null,
          bio: group.bio || null,
          member_count: (count || 0) + 1 // +1 for owner
        });
      }
      // Keep the official Grutto community pinned to the first position.
      enrichedGroups.sort((a, b) => {
        const aIsOfficial = a.id === "678ad24b-273f-4f42-802e-2566470148c9" ||
          a.name.trim().toLocaleLowerCase("nl") === "grutto informatie";
        const bIsOfficial = b.id === "678ad24b-273f-4f42-802e-2566470148c9" ||
          b.name.trim().toLocaleLowerCase("nl") === "grutto informatie";
        return Number(bIsOfficial) - Number(aIsOfficial);
      });
      setMyGroups(enrichedGroups);
    } else {
      setMyGroups([]);
    }
  };

  const loadPublicGroups = async () => {
    // Never show a community until membership, ownership and admin access
    // have all been checked successfully for the signed-in user.
    if (!user) {
      setPublicGroups([]);
      return;
    }

    const [membershipsResult, ownedResult, adminsResult] = await Promise.all([
      supabase
        .from("group_members")
        .select("group_id")
        .eq("user_id", user.id)
        .eq("status", "accepted"),
      supabase
        .from("study_groups")
        .select("id")
        .eq("owner_id", user.id),
      supabase
        .from("group_admins")
        .select("group_id")
        .eq("user_id", user.id),
    ]);

    const membershipError = membershipsResult.error || ownedResult.error || adminsResult.error;
    if (membershipError) {
      console.error("Could not verify community memberships before Discover:", {
        memberships: membershipsResult.error,
        owned: ownedResult.error,
        admins: adminsResult.error,
      });
      // Fail closed: showing a joined community is worse than showing an
      // empty Discover list when Supabase cannot verify the user's access.
      setPublicGroups([]);
      toast.error("Je lidmaatschappen konden niet worden gecontroleerd");
      return;
    }

    const joinedIds = new Set<string>([
      ...(membershipsResult.data || []).map(membership => membership.group_id),
      ...(ownedResult.data || []).map(group => group.id),
      ...(adminsResult.data || []).map(admin => admin.group_id),
    ]);

    const { data, error } = await supabase
      .from("study_groups")
      .select("id, name, avatar_url, banner_url, bio, owner_id, is_public")
      .eq("is_public", true)
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Failed to load public communities:", error);
      setPublicGroups([]);
      toast.error("Kon communities niet laden");
      return;
    }

    // Filter the complete public result, not a limited page that may be
    // dominated by communities the user already belongs to.
    const discoverableGroups = (data || []).filter(group => !joinedIds.has(group.id));
    const enrichedGroups: StudyGroup[] = [];
    for (const group of discoverableGroups) {
      const { count } = await supabase
        .from("group_members")
        .select("*", { count: "exact", head: true })
        .eq("group_id", group.id)
        .eq("status", "accepted");
      enrichedGroups.push({
        ...group,
        banner_url: group.banner_url || null,
        bio: group.bio || null,
        member_count: (count || 0) + 1,
      });
    }
    setPublicGroups(enrichedGroups);
  };

  const loadMyProfile = async () => {
    if (!user) return;
    const { data } = await supabase
      .from("profiles")
      .select("user_id, username, full_name, display_name, avatar_url")
      .eq("user_id", user.id)
      .single();
    if (data) setMyProfile(data);
  };

  const loadPublications = async () => {
    try {
      const { data, error } = await supabase
        .from("publications")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(50);

      if (error) throw error;

      // Enrich with profiles and comment counts
      if (data && data.length > 0) {
        const userIds = [...new Set(data.map(p => p.user_id))];
        const { data: profiles } = await supabase
          .from("profiles")
          .select("user_id, username, full_name, display_name, avatar_url")
          .in("user_id", userIds);

        // Get comment counts
        const pubIds = data.map(p => p.id);
        const { data: commentCounts } = await supabase
          .from("publication_comments")
          .select("publication_id")
          .in("publication_id", pubIds);

        const countMap = new Map<string, number>();
        commentCounts?.forEach(c => {
          countMap.set(c.publication_id, (countMap.get(c.publication_id) || 0) + 1);
        });

        const enriched = data.map(pub => ({
          ...pub,
          profile: profiles?.find(p => p.user_id === pub.user_id),
          comment_count: countMap.get(pub.id) || 0
        }));
        setPublications(enriched);
      } else {
        setPublications([]);
      }
    } catch (error) {
      console.error("Failed to load publications:", error);
    } finally {
      setLoading(false);
    }
  };

  const loadComments = async (publicationId: string) => {
    const { data } = await supabase
      .from("publication_comments")
      .select("*")
      .eq("publication_id", publicationId)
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

      setCommentsMap(prev => new Map(prev).set(publicationId, enrichedComments));
    } else {
      setCommentsMap(prev => new Map(prev).set(publicationId, []));
    }
  };

  const toggleComments = async (publicationId: string) => {
    const newExpanded = new Set(expandedComments);
    if (newExpanded.has(publicationId)) {
      newExpanded.delete(publicationId);
    } else {
      newExpanded.add(publicationId);
      if (!commentsMap.has(publicationId)) {
        await loadComments(publicationId);
      }
    }
    setExpandedComments(newExpanded);
  };

  const postComment = async (publicationId: string) => {
    if (!user) return;
    const content = newComments.get(publicationId)?.trim();
    if (!content) return;

    setPostingComment(publicationId);
    try {
      const { error } = await supabase
        .from("publication_comments")
        .insert({
          publication_id: publicationId,
          user_id: user.id,
          content,
        });

      if (error) throw error;

      setNewComments(prev => {
        const newMap = new Map(prev);
        newMap.delete(publicationId);
        return newMap;
      });
      
      await loadComments(publicationId);
      
      // Update comment count
      setPublications(prev => prev.map(p => 
        p.id === publicationId 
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

  const search = async (query: string) => {
    if (query.length < 2) {
      setSearchResults([]);
      return;
    }

    setIsSearching(true);
    try {
      const results: SearchResultType[] = [];

      // Search profiles
      const { data: profiles } = await supabase
        .from("profiles")
        .select("user_id, username, full_name, display_name, avatar_url")
        .or(`username.ilike.%${query}%,full_name.ilike.%${query}%`)
        .limit(5);

      profiles?.forEach(p => results.push({ type: 'profile', data: p }));

      // Search study groups (only public ones)
      const { data: groups } = await supabase
        .from("study_groups")
        .select("id, name, avatar_url, banner_url, bio, owner_id, is_public")
        .ilike("name", `%${query}%`)
        .eq("is_public", true)
        .limit(5);

      groups?.forEach(g => results.push({ type: 'group', data: { ...g, banner_url: g.banner_url || null, bio: g.bio || null } }));

      setSearchResults(results);
    } catch (error) {
      console.error("Search error:", error);
    } finally {
      setIsSearching(false);
    }
  };

  useEffect(() => {
    const debounce = setTimeout(() => {
      search(searchQuery);
    }, 300);
    return () => clearTimeout(debounce);
  }, [searchQuery]);

  // Handle Ctrl+V paste for images
  useEffect(() => {
    const handlePaste = async (e: ClipboardEvent) => {
      if (activeView !== "ontdekken") return;
      
      const items = e.clipboardData?.items;
      if (!items) return;

      for (const item of items) {
        if (item.type.startsWith('image/')) {
          e.preventDefault();
          const file = item.getAsFile();
          if (file) {
            setSelectedImage(file);
            setSelectedFile(null);
            setSelectedVideo(null);
            setVideoPreview(null);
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
  }, [activeView]);

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast.error("Selecteer een afbeelding");
      return;
    }

    setSelectedImage(file);
    setSelectedFile(null);
    setSelectedVideo(null);
    setVideoPreview(null);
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
    setSelectedFile(null);
    setImagePreview(null);
    setVideoPreview(URL.createObjectURL(file));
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
    setSelectedVideo(null);
    setImagePreview(null);
    setVideoPreview(null);
  };

  const clearAttachments = () => {
    setSelectedImage(null);
    setSelectedFile(null);
    setSelectedVideo(null);
    setImagePreview(null);
    setVideoPreview(null);
    if (imageInputRef.current) imageInputRef.current.value = '';
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (videoInputRef.current) videoInputRef.current.value = '';
  };

  const publishPost = async () => {
    if (!user || (!newContent.trim() && !selectedImage && !selectedFile && !selectedVideo)) {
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
        const filePath = `${user.id}/publications/${Date.now()}-${selectedImage.name}`;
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
        const filePath = `${user.id}/publications/${Date.now()}-${selectedVideo.name}`;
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
        const filePath = `${user.id}/publications/${Date.now()}-${selectedFile.name}`;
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

      // Create publication
      const { error } = await supabase
        .from("publications")
        .insert({
          user_id: user.id,
          content: newContent.trim() || null,
          image_url: imageUrl,
          video_url: videoUrl,
          file_url: fileUrl,
          file_name: fileName,
        });

      if (error) throw error;

      toast.success("Publicatie geplaatst!");
      setNewContent("");
      clearAttachments();
      loadPublications();
    } catch (error) {
      console.error("Publish error:", error);
      toast.error("Kon publicatie niet plaatsen");
    } finally {
      setIsPublishing(false);
    }
  };

  const deletePublication = async () => {
    if (!publicationToDelete) return;

    try {
      const { error } = await supabase
        .from("publications")
        .delete()
        .eq("id", publicationToDelete.id);

      if (error) throw error;
      setPublicationToDelete(null);
      toast.success("Publicatie verwijderd");
      loadPublications();
    } catch (error) {
      toast.error("Kon publicatie niet verwijderen");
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

  return (
    <div className="w-full">
      <div className="mb-6 grid grid-cols-1 items-center gap-4 lg:grid-cols-[1fr_auto_1fr]">
        <PageTitle className="whitespace-nowrap">{location.pathname === "/communities" ? "Communities" : "Ontdekken"}</PageTitle>

        {/* Match the Discover header: centered toggle and search in one row. */}
        <div className="relative flex flex-wrap items-center justify-center gap-3 lg:col-start-2">
          <div className="relative inline-flex h-[46px] w-[400px] max-w-full flex-1 items-center overflow-hidden rounded-full border bg-muted p-1">
          <div
            className="absolute bottom-1 top-1 rounded-full bg-background shadow-sm transition-all duration-300 ease-out"
            style={{
              width: "calc(50% - 4px)",
              left: activeView === "mijn" ? "4px" : "calc(50% + 0px)",
            }}
          />
          <button
            type="button"
            onClick={() => setActiveView("mijn")}
            aria-pressed={activeView === "mijn"}
            className={"relative z-10 flex-1 rounded-full px-4 py-2 text-sm font-medium transition-colors " + (activeView === "mijn" ? "text-foreground" : "text-muted-foreground hover:text-foreground")}
          >
            Mijn Communities
          </button>
          <button
            type="button"
            onClick={() => setActiveView("ontdekken")}
            aria-pressed={activeView === "ontdekken"}
            className={"relative z-10 flex-1 rounded-full px-4 py-2 text-sm font-medium transition-colors " + (activeView === "ontdekken" ? "text-foreground" : "text-muted-foreground hover:text-foreground")}
          >
            Ontdekken
          </button>
        </div>
          <ExpandableSearch
            value={searchQuery}
            onChange={setSearchQuery}
            expanded={searchExpanded}
            onExpandedChange={setSearchExpanded}
            onSubmit={(query) => navigate("/zoeken?q=" + encodeURIComponent(query))}
            placeholder="Zoek gebruikers en communities..."
            expandedWidth="min(500px, calc(100vw - 48px))"
          />
        </div>
      </div>

      {activeView === "mijn" ? (
        // My Communities View - New card design grid
        <div className="space-y-3">
          <p className="text-xs font-medium text-muted-foreground">Mijn communities</p>
          {myGroups.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              <Users className="w-12 h-12 mx-auto mb-4 opacity-50" />
              <p className="text-lg font-medium">Geen communities gevonden</p>
              <p className="text-sm">Ontdek nieuwe communities om lid te worden!</p>
              <Button 
                variant="outline" 
                className="mt-4 rounded-full"
                onClick={() => setActiveView("ontdekken")}
              >
                Ontdekken
              </Button>
            </div>
          ) : (
            // Community Cards Grid - matching the screenshot design with more vertical space
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {myGroups.map((group) => {
                const isAdmin = adminGroupIds.has(group.id);
                return (
                  <CommunityCard
                    key={group.id}
                    id={group.id}
                    name={group.name}
                    avatar_url={group.avatar_url}
                    banner_url={group.banner_url}
                    bio={group.bio}
                    member_count={group.member_count || 1}
                    isVerified={isGroupVerified(group.id)}
                    isAdmin={isAdmin}
                    communitiesView="mijn"
                  />
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-xs font-medium text-muted-foreground">Communities ontdekken</p>
          {publicGroups.length > 0 ? (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {publicGroups.map((group) => (
                <CommunityCard
                  key={group.id}
                  id={group.id}
                  name={group.name}
                  avatar_url={group.avatar_url}
                  banner_url={group.banner_url}
                  bio={group.bio}
                  member_count={group.member_count || 1}
                  isVerified={isGroupVerified(group.id)}
                  isAdmin={adminGroupIds.has(group.id) || group.owner_id === user?.id}
                  communitiesView="ontdekken"
                />
              ))}
            </div>
          ) : (
            <div className="py-12 text-center text-sm text-muted-foreground">
              Er zijn nog geen communities om te ontdekken.
            </div>
          )}
        </div>
      )}

      {/* Delete Confirmation */}
      <AlertDialog open={!!publicationToDelete} onOpenChange={() => setPublicationToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Publicatie verwijderen?</AlertDialogTitle>
            <AlertDialogDescription>
              Deze actie kan niet ongedaan worden gemaakt.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuleren</AlertDialogCancel>
            <AlertDialogAction
              onClick={deletePublication}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Verwijderen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
