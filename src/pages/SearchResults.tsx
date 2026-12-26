import { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { LinkifiedText } from "@/components/LinkifiedText";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { useVerifiedUsers, useVerifiedGroups } from "@/hooks/useVerifiedStatus";
import { ChevronLeft, User, Users, FileText, Hash, BookOpen, MessageCircle, Layers } from "lucide-react";
import { APPS } from "./Discover";
import { format } from "date-fns";
import { nl } from "date-fns/locale";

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
  owner_id: string;
  is_public?: boolean;
}

interface Publication {
  id: string;
  user_id: string;
  content: string | null;
  image_url: string | null;
  file_url: string | null;
  file_name: string | null;
  created_at: string;
  profile?: Profile;
}

interface StudySetResult {
  id: string;
  title: string;
  description: string | null;
  emoji: string | null;
  color: string | null;
  subject_id: string | null;
}

interface GroupPostResult {
  id: string;
  group_id: string;
  sender_id: string;
  content: string | null;
  created_at: string;
  profile?: Profile;
  group?: { id: string; name: string };
}

interface GroupMaterialResult {
  id: string;
  group_id: string;
  filename: string;
  file_type: string;
  file_size: number;
  storage_url: string;
  created_at: string;
  group?: { id: string; name: string };
}

interface FileResult {
  id: string;
  filename: string;
  file_type: string;
  file_size: number;
  upload_date: string;
}

export default function SearchResults() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const query = searchParams.get("q") || "";
  const { user } = useAuth();
  const { verifiedUserIds } = useVerifiedUsers();
  const { verifiedGroupIds } = useVerifiedGroups();

  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [groups, setGroups] = useState<StudyGroup[]>([]);
  const [publications, setPublications] = useState<Publication[]>([]);
  const [studySets, setStudySets] = useState<StudySetResult[]>([]);
  const [groupPosts, setGroupPosts] = useState<GroupPostResult[]>([]);
  const [groupMaterials, setGroupMaterials] = useState<GroupMaterialResult[]>([]);
  const [files, setFiles] = useState<FileResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [myGroupIds, setMyGroupIds] = useState<Set<string>>(new Set());

  // Check if query is a hashtag
  const isHashtag = query.startsWith("#");
  const hashtagQuery = isHashtag ? query.slice(1) : query;

  const matchingApps = isHashtag
    ? []
    : APPS.filter((app) => (app.name + " " + app.description).toLowerCase().includes(query.trim().toLowerCase()));
  const resultCount = profiles.length + groups.length + publications.length
    + studySets.length + groupPosts.length + groupMaterials.length + files.length + matchingApps.length;

  useEffect(() => {
    if (query.trim().length >= 2) {
      void search();
      void loadMyGroups();
    } else {
      setProfiles([]);
      setGroups([]);
      setPublications([]);
      setStudySets([]);
      setGroupPosts([]);
      setGroupMaterials([]);
      setFiles([]);
      setLoading(false);
    }
    // Search is intentionally rerun only when the URL query changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const loadMyGroups = async () => {
    if (!user) return;

    const { data: ownedGroups } = await supabase
      .from("study_groups")
      .select("id")
      .eq("owner_id", user.id);

    const { data: memberGroups } = await supabase
      .from("group_members")
      .select("group_id")
      .eq("user_id", user.id)
      .eq("status", "accepted");

    const ids = new Set<string>();
    ownedGroups?.forEach((group) => ids.add(group.id));
    memberGroups?.forEach((member) => ids.add(member.group_id));
    setMyGroupIds(ids);
  };

  const search = async () => {
    const trimmedQuery = query.trim();
    if (trimmedQuery.length < 2) {
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      if (isHashtag) {
        const { data: pubs, error } = await supabase
          .from("publications")
          .select("*")
          .ilike("content", "%#" + hashtagQuery + "%")
          .order("created_at", { ascending: false })
          .limit(50);
        if (error) throw error;

        const publicationRows = pubs || [];
        const userIds = [...new Set(publicationRows.map((publication) => publication.user_id))];
        let publicationProfiles: Profile[] = [];
        if (userIds.length > 0) {
          const { data } = await supabase
            .from("profiles")
            .select("user_id, username, full_name, display_name, avatar_url")
            .in("user_id", userIds);
          publicationProfiles = (data || []) as Profile[];
        }

        setPublications(publicationRows.map((publication) => ({
          ...publication,
          profile: publicationProfiles.find((profile) => profile.user_id === publication.user_id),
        })));
        setProfiles([]);
        setGroups([]);
        setStudySets([]);
        setGroupPosts([]);
        setGroupMaterials([]);
        setFiles([]);
      } else {
        // Remove PostgREST filter delimiters and wildcard characters from user input.
        const safeQuery = trimmedQuery.replace(/[%_,()]/g, " ").replace(/\s+/g, " ").trim();
        if (!safeQuery) {
          setProfiles([]);
          setGroups([]);
          setPublications([]);
          setStudySets([]);
          setGroupPosts([]);
          setGroupMaterials([]);
          setFiles([]);
          return;
        }

        const pattern = "%" + safeQuery + "%";
        const [
          profileResponse,
          groupResponse,
          publicationResponse,
          studySetResponse,
          groupPostResponse,
          groupMaterialResponse,
          fileResponse,
        ] = await Promise.all([
          supabase
            .from("profiles")
            .select("user_id, username, full_name, display_name, avatar_url")
            .or("username.ilike." + pattern + ",full_name.ilike." + pattern + ",display_name.ilike." + pattern)
            .limit(10),
          supabase
            .from("study_groups")
            .select("id, name, avatar_url, owner_id, is_public")
            .ilike("name", pattern)
            .eq("is_public", true)
            .limit(10),
          supabase
            .from("publications")
            .select("*")
            .ilike("content", pattern)
            .order("created_at", { ascending: false })
            .limit(25),
          supabase
            .from("study_sets")
            .select("id, title, description, emoji, color, subject_id")
            .or("title.ilike." + pattern + ",description.ilike." + pattern)
            .order("updated_at", { ascending: false })
            .limit(15),
          supabase
            .from("group_messages")
            .select("id, group_id, sender_id, content, created_at")
            .ilike("content", pattern)
            .order("created_at", { ascending: false })
            .limit(25),
          supabase
            .from("group_materials")
            .select("id, group_id, filename, file_type, file_size, storage_url, created_at")
            .ilike("filename", pattern)
            .order("created_at", { ascending: false })
            .limit(15),
          supabase
            .from("files")
            .select("id, filename, file_type, file_size, upload_date")
            .ilike("filename", pattern)
            .is("deleted_at", null)
            .order("upload_date", { ascending: false })
            .limit(15),
        ]);

        const publicationRows = publicationResponse.data || [];
        const postRows = groupPostResponse.data || [];
        const materialRows = groupMaterialResponse.data || [];
        const relatedUserIds = [...new Set([
          ...publicationRows.map((publication) => publication.user_id),
          ...postRows.map((post) => post.sender_id),
        ])];
        const relatedGroupIds = [...new Set([
          ...postRows.map((post) => post.group_id),
          ...materialRows.map((material) => material.group_id),
        ])];

        let relatedProfiles: Profile[] = [];
        if (relatedUserIds.length > 0) {
          const { data } = await supabase
            .from("profiles")
            .select("user_id, username, full_name, display_name, avatar_url")
            .in("user_id", relatedUserIds);
          relatedProfiles = (data || []) as Profile[];
        }

        let relatedGroups: Array<{ id: string; name: string }> = [];
        if (relatedGroupIds.length > 0) {
          const { data } = await supabase
            .from("study_groups")
            .select("id, name")
            .in("id", relatedGroupIds);
          relatedGroups = (data || []) as Array<{ id: string; name: string }>;
        }

        [profileResponse, groupResponse, publicationResponse, studySetResponse, groupPostResponse, groupMaterialResponse, fileResponse]
          .forEach((response) => {
            if (response.error) console.error("Search source failed:", response.error);
          });

        setProfiles((profileResponse.data || []) as Profile[]);
        setGroups((groupResponse.data || []) as StudyGroup[]);
        setPublications(publicationRows.map((publication) => ({
          ...publication,
          profile: relatedProfiles.find((profile) => profile.user_id === publication.user_id),
        })));
        setStudySets((studySetResponse.data || []) as StudySetResult[]);
        setGroupPosts(postRows.map((post) => ({
          ...post,
          profile: relatedProfiles.find((profile) => profile.user_id === post.sender_id),
          group: relatedGroups.find((group) => group.id === post.group_id),
        })) as GroupPostResult[]);
        setGroupMaterials(materialRows.map((material) => ({
          ...material,
          group: relatedGroups.find((group) => group.id === material.group_id),
        })) as GroupMaterialResult[]);
        setFiles((fileResponse.data || []) as FileResult[]);
      }
    } catch (error) {
      console.error("Search error:", error);
      setProfiles([]);
      setGroups([]);
      setPublications([]);
      setStudySets([]);
      setGroupPosts([]);
      setGroupMaterials([]);
      setFiles([]);
    } finally {
      setLoading(false);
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

  if (loading) {
    return (
      <div className="w-full max-w-2xl mx-auto">
        <div className="flex items-center gap-4 mb-6">
          <Button variant="ghost" size="icon" onClick={() => navigate(-1)} className="rounded-full">
            <ChevronLeft className="w-5 h-5" />
          </Button>
          <h1 className="text-2xl font-bold">Zoekresultaten</h1>
        </div>
        <div className="flex items-center justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
        </div>
      </div>
    );
  }

  const hasNoResults = resultCount === 0;

  return (
    <div className="w-full">
      <div className="flex items-center gap-4 mb-6">
        <Button variant="ghost" size="icon" onClick={() => navigate(-1)} className="rounded-full">
          <ChevronLeft className="w-5 h-5" />
        </Button>
        <div>
          <h1 className="text-2xl font-bold">
            {isHashtag ? (
              <span className="flex items-center gap-2">
                <Hash className="w-6 h-6" />
                {hashtagQuery}
              </span>
            ) : (
              `Resultaten voor "${query}"`
            )}
          </h1>
          <p className="text-sm text-muted-foreground">
            {resultCount} resultaten
          </p>
        </div>
      </div>

      {hasNoResults ? (
        <div className="text-center py-12">
          <p className="text-muted-foreground">Geen resultaten gevonden voor "{query}"</p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Apps */}
          {matchingApps.length > 0 && (
            <section>
              <h2 className="mb-3 text-sm font-medium text-muted-foreground">Apps</h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {matchingApps.map((app) => {
                  const Icon = app.icon;
                  return (
                    <Card
                      key={app.id}
                      className="cursor-pointer transition-shadow hover:shadow-md"
                      onClick={() => navigate(app.path)}
                    >
                      <CardContent className="flex items-center gap-3 p-4">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-muted">
                          <Icon className="h-5 w-5 text-foreground" />
                        </div>
                        <div className="min-w-0">
                          <p className="font-medium">{app.name}</p>
                          <p className="line-clamp-2 text-sm text-muted-foreground">{app.description}</p>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </section>
          )}

          {/* Study material and flashcard sets */}
          {studySets.length > 0 && (
            <section>
              <h2 className="mb-3 text-sm font-medium text-muted-foreground">Lesmateriaal</h2>
              <div className="space-y-2">
                {studySets.map((set) => (
                  <Card
                    key={set.id}
                    className="cursor-pointer transition-shadow hover:shadow-md"
                    onClick={() => navigate("/studieset/" + set.id)}
                  >
                    <CardContent className="flex items-center gap-3 p-4">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-muted text-xl">
                        {set.emoji || <BookOpen className="h-5 w-5" />}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="font-medium">{set.title}</p>
                        {set.description && <p className="line-clamp-2 text-sm text-muted-foreground">{set.description}</p>}
                        <p className="mt-1 text-xs text-muted-foreground">Studieset</p>
                      </div>
                      <Layers className="h-4 w-4 shrink-0 text-muted-foreground" />
                    </CardContent>
                  </Card>
                ))}
              </div>
            </section>
          )}

          {/* Personal files and shared files visible to this account */}
          {files.length > 0 && (
            <section>
              <h2 className="mb-3 text-sm font-medium text-muted-foreground">Bestanden</h2>
              <div className="space-y-2">
                {files.map((file) => (
                  <Card
                    key={file.id}
                    className="cursor-pointer transition-shadow hover:shadow-md"
                    onClick={() => navigate("/materialen/preview/" + file.id)}
                  >
                    <CardContent className="flex items-center gap-3 p-4">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted">
                        <FileText className="h-5 w-5 text-muted-foreground" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{file.filename}</p>
                        <p className="text-xs text-muted-foreground">
                          {file.file_type} · {formatDate(file.upload_date)}
                        </p>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </section>
          )}

          {/* Accounts Section */}
          {profiles.length > 0 && (
            <div>
              <h2 className="text-sm font-medium text-muted-foreground mb-3">
                Accounts
              </h2>
              <div className="space-y-2">
                {profiles.map((p) => (
                  <Card 
                    key={p.user_id} 
                    className="cursor-pointer hover:shadow-md transition-shadow"
                    onClick={() => navigate(`/profiel/${encodeURIComponent(p.username)}?user_id=${encodeURIComponent(p.user_id)}`)}
                  >
                    <CardContent className="p-4 flex items-center gap-3">
                      <Avatar className="w-12 h-12">
                        {p.avatar_url && <AvatarImage src={p.avatar_url} className="object-cover" />}
                        <AvatarFallback>{getInitials(p.display_name || p.full_name)}</AvatarFallback>
                      </Avatar>
                      <div className="flex-1">
                        <p className="font-medium flex items-center">
                          {p.display_name || p.full_name}
                          {verifiedUserIds.includes(p.user_id) && <VerifiedBadge />}
                        </p>
                        <p className="text-sm text-muted-foreground">@{p.username}</p>
                      </div>
                      <Button size="sm" variant="outline" className="rounded-full">
                        Bekijk
                      </Button>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          )}

          {/* Communities Section */}
          {groups.length > 0 && (
            <div>
              <h2 className="text-sm font-medium text-muted-foreground mb-3">
                Communities
              </h2>
              <div className="space-y-2">
                {groups.map((g) => {
                  const isMember = myGroupIds.has(g.id);
                  const isOwner = g.owner_id === user?.id;
                  
                  return (
                    <Card 
                      key={g.id} 
                      className="cursor-pointer hover:shadow-md transition-shadow"
                      onClick={() => {
                        if (isMember || isOwner) {
                          navigate("/community/" + g.id);
                        } else {
                          navigate(`/groep/${g.id}`);
                        }
                      }}
                    >
                      <CardContent className="p-4 flex items-center gap-3">
                        <Avatar className="w-12 h-12 bg-background">
                          {g.avatar_url && <AvatarImage src={g.avatar_url} className="object-cover" />}
                          <AvatarFallback className="bg-background text-primary">
                            <Users className="w-6 h-6" />
                          </AvatarFallback>
                        </Avatar>
                        <div className="flex-1">
                          <p className="font-medium flex items-center">
                            {g.name}
                            {verifiedGroupIds.includes(g.id) && <VerifiedBadge />}
                          </p>
                          <p className="text-sm text-muted-foreground">Community</p>
                        </div>
                        <Button size="sm" variant="outline" className="rounded-full">
                          Bekijk
                        </Button>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </div>
          )}

          {/* Posts/messages in communities */}
          {groupPosts.length > 0 && (
            <section>
              <h2 className="mb-3 text-sm font-medium text-muted-foreground">Community-posts</h2>
              <div className="space-y-3">
                {groupPosts.map((post) => (
                  <Card
                    key={post.id}
                    className="cursor-pointer transition-shadow hover:shadow-md"
                    onClick={() => navigate("/community/" + post.group_id)}
                  >
                    <CardContent className="p-4">
                      <div className="mb-2 flex items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-2">
                          <MessageCircle className="h-4 w-4 shrink-0 text-muted-foreground" />
                          <span className="truncate text-sm font-medium">{post.group?.name || "Community"}</span>
                        </div>
                        <span className="shrink-0 text-xs text-muted-foreground">{formatDate(post.created_at)}</span>
                      </div>
                      {post.profile && (
                        <p className="mb-2 text-xs text-muted-foreground">
                          {post.profile.display_name || post.profile.full_name} · @{post.profile.username}
                        </p>
                      )}
                      {post.content && (
                        <p className="whitespace-pre-wrap text-sm text-foreground">
                          <LinkifiedText text={post.content} />
                        </p>
                      )}
                    </CardContent>
                  </Card>
                ))}
              </div>
            </section>
          )}

          {/* Shared community files and lesson material */}
          {groupMaterials.length > 0 && (
            <section>
              <h2 className="mb-3 text-sm font-medium text-muted-foreground">Community-lesmateriaal</h2>
              <div className="space-y-2">
                {groupMaterials.map((material) => (
                  <Card
                    key={material.id}
                    className="cursor-pointer transition-shadow hover:shadow-md"
                    onClick={() => navigate("/community/" + material.group_id)}
                  >
                    <CardContent className="flex items-center gap-3 p-4">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted">
                        <FileText className="h-5 w-5 text-muted-foreground" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{material.filename}</p>
                        <p className="text-xs text-muted-foreground">
                          {material.group?.name || "Community"} · {formatDate(material.created_at)}
                        </p>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </section>
          )}

          {/* Publications Section */}
          {publications.length > 0 && (
            <div>
              <h2 className="text-sm font-medium text-muted-foreground mb-3">
                Posts
              </h2>
              <div className="space-y-4">
                {publications.map((pub) => (
                  <Card key={pub.id}>
                    <CardContent className="p-4">
                      <div 
                        className="flex items-center gap-3 mb-3 cursor-pointer"
                        onClick={() => pub.profile?.username && navigate(`/profiel/${encodeURIComponent(pub.profile.username)}?user_id=${encodeURIComponent(pub.profile.user_id)}`)}
                      >
                        <Avatar className="w-10 h-10">
                          {pub.profile?.avatar_url && <AvatarImage src={pub.profile.avatar_url} className="object-cover" />}
                          <AvatarFallback>
                            {getInitials(pub.profile?.display_name || pub.profile?.full_name || "?")}
                          </AvatarFallback>
                        </Avatar>
                        <div>
                          <p className="font-medium flex items-center">
                            {pub.profile?.display_name || pub.profile?.full_name}
                            {pub.profile && verifiedUserIds.includes(pub.profile.user_id) && <VerifiedBadge />}
                          </p>
                          <p className="text-sm text-muted-foreground">
                            @{pub.profile?.username} • {formatDate(pub.created_at)}
                          </p>
                        </div>
                      </div>

                      {pub.content && (
                        <p className="text-foreground whitespace-pre-wrap mb-3">
                          <LinkifiedText text={pub.content} />
                        </p>
                      )}

                      {pub.image_url && (
                        <img
                          src={pub.image_url}
                          alt="Publication"
                          className="rounded-xl max-h-96 object-cover w-full"
                        />
                      )}

                      {pub.file_url && pub.file_name && (
                        <a
                          href={pub.file_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-2 p-3 rounded-xl bg-muted hover:bg-muted/80 transition-colors"
                        >
                          <FileText className="w-5 h-5 text-primary" />
                          <span className="text-sm font-medium truncate">{pub.file_name}</span>
                        </a>
                      )}
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
