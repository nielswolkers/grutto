export interface Flashcard {
  id: string;
  term: string;
  definition: string;
}

export interface StudySetLiveParticipant {
  user_id: string;
  username: string;
  display_name: string | null;
  full_name: string;
  avatar_url: string | null;
  can_edit?: boolean;
}

export interface StudySet {
  id: string;
  title: string;
  description: string;
  emoji: string;
  cards: Flashcard[];
  createdAt: number;
  lastStudied?: number;
  color: string;
  subjectId?: string;
  ownerId?: string;
  isOwner?: boolean;
  canEdit?: boolean;
  isPublic?: boolean;
  isInLibrary?: boolean;
  methodId?: string | null;
  textbookId?: string | null;
  methodName?: string | null;
  textbookLabel?: string | null;
  copiedFromSetId?: string | null;
  savedCopyId?: string | null;
  liveParticipants?: StudySetLiveParticipant[];
}

export type StudyMode = "flashcards" | "quiz" | "learn" | "match";
