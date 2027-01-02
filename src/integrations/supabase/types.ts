export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      ai_behavior_rules: {
        Row: {
          instruction: string
          is_active: boolean
          priority: number
          rule_key: string
          rule_scope: string
          title: string
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          instruction: string
          is_active?: boolean
          priority?: number
          rule_key: string
          rule_scope?: string
          title: string
          updated_at?: string
          version?: number
        }
        Update: {
          instruction?: string
          is_active?: boolean
          priority?: number
          rule_key?: string
          rule_scope?: string
          title?: string
          updated_at?: string
          version?: number
        }
        Relationships: []
      }
      ai_eval_cases: {
        Row: {
          case_key: string
          category: string
          created_at: string
          expected_behavior: string
          forbidden_behavior: string[]
          id: string
          is_active: boolean
          language: string
          must_use_tools: string[]
          prompt: string
        }
        ComputedFields: never
        Insert: {
          case_key: string
          category: string
          created_at?: string
          expected_behavior: string
          forbidden_behavior?: string[]
          id?: string
          is_active?: boolean
          language?: string
          must_use_tools?: string[]
          prompt: string
        }
        Update: {
          case_key?: string
          category?: string
          created_at?: string
          expected_behavior?: string
          forbidden_behavior?: string[]
          id?: string
          is_active?: boolean
          language?: string
          must_use_tools?: string[]
          prompt?: string
        }
        Relationships: []
      }
      ai_feedback: {
        Row: {
          assistant_response: string | null
          category: string
          created_at: string
          expected_behavior: string | null
          id: string
          message_id: string | null
          metadata: NonNullable<Json>
          rating: number | null
          thread_id: string | null
          user_correction: string | null
          user_id: string
          user_prompt: string | null
        }
        ComputedFields: never
        Insert: {
          assistant_response?: string | null
          category: string
          created_at?: string
          expected_behavior?: string | null
          id?: string
          message_id?: string | null
          metadata?: NonNullable<Json>
          rating?: number | null
          thread_id?: string | null
          user_correction?: string | null
          user_id: string
          user_prompt?: string | null
        }
        Update: {
          assistant_response?: string | null
          category?: string
          created_at?: string
          expected_behavior?: string | null
          id?: string
          message_id?: string | null
          metadata?: NonNullable<Json>
          rating?: number | null
          thread_id?: string | null
          user_correction?: string | null
          user_id?: string
          user_prompt?: string | null
        }
        Relationships: []
      }
      ai_knowledge_documents: {
        Row: {
          category: string
          content: string
          content_hash: string | null
          created_at: string
          embedding: string | null
          embedding_model: string | null
          id: string
          is_active: boolean
          language: string
          metadata: NonNullable<Json>
          search_vector: unknown
          slug: string
          source_path: string | null
          source_type: string
          source_url: string | null
          tags: string[]
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          content: string
          content_hash?: string | null
          created_at?: string
          embedding?: string | null
          embedding_model?: string | null
          id?: string
          is_active?: boolean
          language?: string
          metadata?: NonNullable<Json>
          search_vector?: unknown
          slug: string
          source_path?: string | null
          source_type?: string
          source_url?: string | null
          tags?: string[]
          title: string
          updated_at?: string
        }
        Update: {
          category?: string
          content?: string
          content_hash?: string | null
          created_at?: string
          embedding?: string | null
          embedding_model?: string | null
          id?: string
          is_active?: boolean
          language?: string
          metadata?: NonNullable<Json>
          search_vector?: unknown
          slug?: string
          source_path?: string | null
          source_type?: string
          source_url?: string | null
          tags?: string[]
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      calendar_connections: {
        Row: {
          connected_at: string
          display_name: string | null
          ics_url: string
          id: string
          provider: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          connected_at?: string
          display_name?: string | null
          ics_url: string
          id?: string
          provider: string
          updated_at?: string
          user_id: string
        }
        Update: {
          connected_at?: string
          display_name?: string | null
          ics_url?: string
          id?: string
          provider?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      calendar_events: {
        Row: {
          all_day: boolean | null
          color: string
          created_at: string
          description: string | null
          end_time: string
          event_type: string
          id: string
          location: string | null
          reminder_minutes: number | null
          repeat_type: string | null
          start_time: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          all_day?: boolean | null
          color?: string
          created_at?: string
          description?: string | null
          end_time: string
          event_type?: string
          id?: string
          location?: string | null
          reminder_minutes?: number | null
          repeat_type?: string | null
          start_time: string
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          all_day?: boolean | null
          color?: string
          created_at?: string
          description?: string | null
          end_time?: string
          event_type?: string
          id?: string
          location?: string | null
          reminder_minutes?: number | null
          repeat_type?: string | null
          start_time?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      event_invitations: {
        Row: {
          created_at: string
          event_id: string
          id: string
          invitee_id: string
          inviter_id: string
          responded_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_id: string
          id?: string
          invitee_id: string
          inviter_id: string
          responded_at?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          event_id?: string
          id?: string
          invitee_id?: string
          inviter_id?: string
          responded_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_invitations_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "calendar_events"
            referencedColumns: ["id"]
          },
        ]
      }
      exam_ai_difficulties: {
        Row: {
          confidence: string
          created_at: string
          difficulty_tags: string[]
          domain: string | null
          exam_item_id: string
          exam_session_id: string | null
          id: string
          learning_gap_summary: string
          level: string
          question_number: string
          subject: string
          user_id: string
          user_question: string
        }
        ComputedFields: never
        Insert: {
          confidence?: string
          created_at?: string
          difficulty_tags?: string[]
          domain?: string | null
          exam_item_id: string
          exam_session_id?: string | null
          id?: string
          learning_gap_summary: string
          level: string
          question_number: string
          subject: string
          user_id: string
          user_question: string
        }
        Update: {
          confidence?: string
          created_at?: string
          difficulty_tags?: string[]
          domain?: string | null
          exam_item_id?: string
          exam_session_id?: string | null
          id?: string
          learning_gap_summary?: string
          level?: string
          question_number?: string
          subject?: string
          user_id?: string
          user_question?: string
        }
        Relationships: [
          {
            foreignKeyName: "exam_ai_difficulties_exam_session_id_fkey"
            columns: ["exam_session_id"]
            isOneToOne: false
            referencedRelation: "exam_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      exam_ai_saved_conversations: {
        Row: {
          created_at: string
          exam_item_id: string
          exam_session_id: string
          id: string
          level: string
          messages: NonNullable<Json>
          question_number: string
          saved_at: string
          subject: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          exam_item_id: string
          exam_session_id: string
          id?: string
          level: string
          messages?: NonNullable<Json>
          question_number: string
          saved_at?: string
          subject: string
          title?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          exam_item_id?: string
          exam_session_id?: string
          id?: string
          level?: string
          messages?: NonNullable<Json>
          question_number?: string
          saved_at?: string
          subject?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "exam_ai_saved_conversations_exam_session_id_fkey"
            columns: ["exam_session_id"]
            isOneToOne: false
            referencedRelation: "exam_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      exam_domains: {
        Row: {
          ce: boolean
          code: string
          id: string
          keywords: string[]
          level: string
          parent_code: string | null
          source_name: string
          source_url: string
          subject: string
          syllabus_year: number
          title: string
        }
        ComputedFields: never
        Insert: {
          ce?: boolean
          code: string
          id?: string
          keywords?: string[]
          level: string
          parent_code?: string | null
          source_name: string
          source_url: string
          subject: string
          syllabus_year: number
          title: string
        }
        Update: {
          ce?: boolean
          code?: string
          id?: string
          keywords?: string[]
          level?: string
          parent_code?: string | null
          source_name?: string
          source_url?: string
          subject?: string
          syllabus_year?: number
          title?: string
        }
        Relationships: []
      }
      exam_goals: {
        Row: {
          created_at: string
          id: string
          is_exam_topic: boolean
          level: string
          notes: string | null
          section: string | null
          subject: string
          target_date: string | null
          target_percentage: number
          topic: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_exam_topic?: boolean
          level: string
          notes?: string | null
          section?: string | null
          subject: string
          target_date?: string | null
          target_percentage?: number
          topic: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_exam_topic?: boolean
          level?: string
          notes?: string | null
          section?: string | null
          subject?: string
          target_date?: string | null
          target_percentage?: number
          topic?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      exam_practice_sites: {
        Row: {
          id: number
          name: string
          subject: string
          url: string
        }
        ComputedFields: never
        Insert: {
          id?: number
          name: string
          subject: string
          url: string
        }
        Update: {
          id?: number
          name?: string
          subject?: string
          url?: string
        }
        Relationships: []
      }
      exam_profiles: {
        Row: {
          created_at: string
          exam_year: number
          level: string
          selected_subjects: string[]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          exam_year?: number
          level: string
          selected_subjects?: string[]
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          exam_year?: number
          level?: string
          selected_subjects?: string[]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      exam_progress: {
        Row: {
          attempts: number
          domain_code: string
          domain_title: string
          earned_points: number
          id: string
          last_practiced_at: string | null
          level: string
          scored_attempts: number
          subject: string
          total_points: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          domain_code: string
          domain_title: string
          earned_points?: number
          id?: string
          last_practiced_at?: string | null
          level: string
          scored_attempts?: number
          subject: string
          total_points?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          attempts?: number
          domain_code?: string
          domain_title?: string
          earned_points?: number
          id?: string
          last_practiced_at?: string | null
          level?: string
          scored_attempts?: number
          subject?: string
          total_points?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      exam_sessions: {
        Row: {
          answers: NonNullable<Json>
          completed_at: string | null
          earned_points: number | null
          id: string
          items: NonNullable<Json>
          level: string
          mode: string
          source_name: string | null
          started_at: string
          status: string
          subject: string
          title: string
          topic_code: string | null
          topic_title: string | null
          total_points: number | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          answers?: NonNullable<Json>
          completed_at?: string | null
          earned_points?: number | null
          id?: string
          items?: NonNullable<Json>
          level: string
          mode?: string
          source_name?: string | null
          started_at?: string
          status?: string
          subject: string
          title: string
          topic_code?: string | null
          topic_title?: string | null
          total_points?: number | null
          updated_at?: string
          user_id: string
        }
        Update: {
          answers?: NonNullable<Json>
          completed_at?: string | null
          earned_points?: number | null
          id?: string
          items?: NonNullable<Json>
          level?: string
          mode?: string
          source_name?: string | null
          started_at?: string
          status?: string
          subject?: string
          title?: string
          topic_code?: string | null
          topic_title?: string | null
          total_points?: number | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      exam_topics: {
        Row: {
          id: string
          kind: string
          level: string
          section: string | null
          source_name: string
          source_page_url: string | null
          source_url: string
          subject: string
          topic: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          kind?: string
          level: string
          section?: string | null
          source_name: string
          source_page_url?: string | null
          source_url: string
          subject: string
          topic: string
          updated_at?: string
        }
        Update: {
          id?: string
          kind?: string
          level?: string
          section?: string | null
          source_name?: string
          source_page_url?: string | null
          source_url?: string
          subject?: string
          topic?: string
          updated_at?: string
        }
        Relationships: []
      }
      file_shares: {
        Row: {
          file_id: string
          id: string
          shared_by_user_id: string
          shared_date: string
          shared_with_user_id: string
        }
        ComputedFields: never
        Insert: {
          file_id: string
          id?: string
          shared_by_user_id: string
          shared_date?: string
          shared_with_user_id: string
        }
        Update: {
          file_id?: string
          id?: string
          shared_by_user_id?: string
          shared_date?: string
          shared_with_user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "file_shares_file_id_fkey"
            columns: ["file_id"]
            isOneToOne: false
            referencedRelation: "files"
            referencedColumns: ["id"]
          },
        ]
      }
      files: {
        Row: {
          deleted_at: string | null
          deleted_by: string | null
          file_size: number
          file_type: string
          filename: string
          folder_id: string | null
          id: string
          is_favorite: boolean | null
          owner_id: string
          storage_url: string
          updated_at: string
          upload_date: string
        }
        ComputedFields: never
        Insert: {
          deleted_at?: string | null
          deleted_by?: string | null
          file_size: number
          file_type: string
          filename: string
          folder_id?: string | null
          id?: string
          is_favorite?: boolean | null
          owner_id: string
          storage_url: string
          updated_at?: string
          upload_date?: string
        }
        Update: {
          deleted_at?: string | null
          deleted_by?: string | null
          file_size?: number
          file_type?: string
          filename?: string
          folder_id?: string | null
          id?: string
          is_favorite?: boolean | null
          owner_id?: string
          storage_url?: string
          updated_at?: string
          upload_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "files_folder_id_fkey"
            columns: ["folder_id"]
            isOneToOne: false
            referencedRelation: "folders"
            referencedColumns: ["id"]
          },
        ]
      }
      folders: {
        Row: {
          color: string
          created_at: string
          deleted_at: string | null
          deleted_by: string | null
          id: string
          name: string
          owner_id: string
          parent_folder_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          color?: string
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          name: string
          owner_id: string
          parent_folder_id?: string | null
          updated_at?: string
        }
        Update: {
          color?: string
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          name?: string
          owner_id?: string
          parent_folder_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "folders_parent_folder_id_fkey"
            columns: ["parent_folder_id"]
            isOneToOne: false
            referencedRelation: "folders"
            referencedColumns: ["id"]
          },
        ]
      }
      follow_requests: {
        Row: {
          created_at: string
          id: string
          requester_id: string
          status: string
          target_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          requester_id: string
          status?: string
          target_id: string
        }
        Update: {
          created_at?: string
          id?: string
          requester_id?: string
          status?: string
          target_id?: string
        }
        Relationships: []
      }
      follows: {
        Row: {
          created_at: string
          follower_id: string
          following_id: string
          id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          follower_id: string
          following_id: string
          id?: string
        }
        Update: {
          created_at?: string
          follower_id?: string
          following_id?: string
          id?: string
        }
        Relationships: []
      }
      google_calendar_connections: {
        Row: {
          access_token: string | null
          connected_at: string
          google_email: string | null
          google_name: string | null
          id: string
          refresh_token: string | null
          token_expiry: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          access_token?: string | null
          connected_at?: string
          google_email?: string | null
          google_name?: string | null
          id?: string
          refresh_token?: string | null
          token_expiry?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          access_token?: string | null
          connected_at?: string
          google_email?: string | null
          google_name?: string | null
          id?: string
          refresh_token?: string | null
          token_expiry?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      group_admin_requests: {
        Row: {
          created_at: string
          group_id: string
          id: string
          requester_id: string
          responded_at: string | null
          status: string
          target_admin_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          group_id: string
          id?: string
          requester_id: string
          responded_at?: string | null
          status?: string
          target_admin_id: string
        }
        Update: {
          created_at?: string
          group_id?: string
          id?: string
          requester_id?: string
          responded_at?: string | null
          status?: string
          target_admin_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_admin_requests_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "study_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      group_admins: {
        Row: {
          created_at: string
          group_id: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          group_id: string
          id?: string
          user_id: string
        }
        Update: {
          created_at?: string
          group_id?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_admins_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "study_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      group_first_visits: {
        Row: {
          group_id: string
          id: string
          user_id: string
          visited_at: string
        }
        ComputedFields: never
        Insert: {
          group_id: string
          id?: string
          user_id: string
          visited_at?: string
        }
        Update: {
          group_id?: string
          id?: string
          user_id?: string
          visited_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_first_visits_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "study_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      group_materials: {
        Row: {
          created_at: string
          file_size: number
          file_type: string
          filename: string
          group_id: string
          id: string
          storage_url: string
          uploaded_by: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_size: number
          file_type: string
          filename: string
          group_id: string
          id?: string
          storage_url: string
          uploaded_by: string
        }
        Update: {
          created_at?: string
          file_size?: number
          file_type?: string
          filename?: string
          group_id?: string
          id?: string
          storage_url?: string
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_materials_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "study_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      group_members: {
        Row: {
          created_at: string
          group_id: string
          id: string
          invited_by: string
          request_type: string | null
          responded_at: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          group_id: string
          id?: string
          invited_by: string
          request_type?: string | null
          responded_at?: string | null
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          group_id?: string
          id?: string
          invited_by?: string
          request_type?: string | null
          responded_at?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_members_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "study_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      group_message_comments: {
        Row: {
          content: string
          created_at: string
          id: string
          message_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          id?: string
          message_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          message_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_message_comments_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "group_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      group_messages: {
        Row: {
          content: string | null
          created_at: string
          file_id: string | null
          file_name: string | null
          file_url: string | null
          group_id: string
          id: string
          image_url: string | null
          is_pinned: boolean | null
          sender_id: string
          study_set_id: string | null
          task_id: string | null
          video_url: string | null
        }
        ComputedFields: never
        Insert: {
          content?: string | null
          created_at?: string
          file_id?: string | null
          file_name?: string | null
          file_url?: string | null
          group_id: string
          id?: string
          image_url?: string | null
          is_pinned?: boolean | null
          sender_id: string
          study_set_id?: string | null
          task_id?: string | null
          video_url?: string | null
        }
        Update: {
          content?: string | null
          created_at?: string
          file_id?: string | null
          file_name?: string | null
          file_url?: string | null
          group_id?: string
          id?: string
          image_url?: string | null
          is_pinned?: boolean | null
          sender_id?: string
          study_set_id?: string | null
          task_id?: string | null
          video_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "group_messages_file_id_fkey"
            columns: ["file_id"]
            isOneToOne: false
            referencedRelation: "files"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_messages_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "study_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_messages_study_set_id_fkey"
            columns: ["study_set_id"]
            isOneToOne: false
            referencedRelation: "study_sets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_messages_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      group_stories: {
        Row: {
          created_at: string
          group_id: string
          id: string
          image_url: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          group_id: string
          id?: string
          image_url: string
          user_id: string
        }
        Update: {
          created_at?: string
          group_id?: string
          id?: string
          image_url?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_stories_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "study_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      grutto_dev_feedback: {
        Row: {
          browser_online: boolean | null
          browser_user_agent: string | null
          component_stack: string | null
          created_at: string
          error_code: string | null
          error_message: string
          error_name: string | null
          error_source: string
          id: string
          route: string | null
          stack_trace: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          browser_online?: boolean | null
          browser_user_agent?: string | null
          component_stack?: string | null
          created_at?: string
          error_code?: string | null
          error_message: string
          error_name?: string | null
          error_source: string
          id?: string
          route?: string | null
          stack_trace?: string | null
          user_id: string
        }
        Update: {
          browser_online?: boolean | null
          browser_user_agent?: string | null
          component_stack?: string | null
          created_at?: string
          error_code?: string | null
          error_message?: string
          error_name?: string | null
          error_source?: string
          id?: string
          route?: string | null
          stack_trace?: string | null
          user_id?: string
        }
        Relationships: []
      }
      grutto_resource_shares: {
        Row: {
          group_id: string | null
          id: string
          owner_id: string
          payload: NonNullable<Json>
          recipient_id: string | null
          resource_id: string | null
          resource_type: string
          shared_at: string
          title: string
        }
        ComputedFields: never
        Insert: {
          group_id?: string | null
          id?: string
          owner_id: string
          payload?: NonNullable<Json>
          recipient_id?: string | null
          resource_id?: string | null
          resource_type: string
          shared_at?: string
          title: string
        }
        Update: {
          group_id?: string | null
          id?: string
          owner_id?: string
          payload?: NonNullable<Json>
          recipient_id?: string | null
          resource_id?: string | null
          resource_type?: string
          shared_at?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "grutto_resource_shares_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "study_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      lesson_items: {
        Row: {
          content: string | null
          created_at: string
          file_id: string | null
          id: string
          item_type: string
          lesson_id: string
          sort_order: number | null
          storage_url: string | null
          title: string
          updated_at: string
          user_id: string
          youtube_url: string | null
        }
        ComputedFields: never
        Insert: {
          content?: string | null
          created_at?: string
          file_id?: string | null
          id?: string
          item_type: string
          lesson_id: string
          sort_order?: number | null
          storage_url?: string | null
          title: string
          updated_at?: string
          user_id: string
          youtube_url?: string | null
        }
        Update: {
          content?: string | null
          created_at?: string
          file_id?: string | null
          id?: string
          item_type?: string
          lesson_id?: string
          sort_order?: number | null
          storage_url?: string | null
          title?: string
          updated_at?: string
          user_id?: string
          youtube_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lesson_items_file_id_fkey"
            columns: ["file_id"]
            isOneToOne: false
            referencedRelation: "files"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lesson_items_lesson_id_fkey"
            columns: ["lesson_id"]
            isOneToOne: false
            referencedRelation: "lessons"
            referencedColumns: ["id"]
          },
        ]
      }
      lessons: {
        Row: {
          created_at: string
          id: string
          name: string
          subject_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          subject_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          subject_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lessons_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      login_rate_limits: {
        Row: {
          attempts: number
          key: string
          window_started_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          key: string
          window_started_at?: string
        }
        Update: {
          attempts?: number
          key?: string
          window_started_at?: string
        }
        Relationships: []
      }
      magister_connections: {
        Row: {
          connected_at: string
          courses: string[]
          last_synced_at: string | null
          refresh_token: string | null
          selected_year_ids: number[]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          connected_at?: string
          courses?: string[]
          last_synced_at?: string | null
          refresh_token?: string | null
          selected_year_ids?: number[]
          updated_at?: string
          user_id: string
        }
        Update: {
          connected_at?: string
          courses?: string[]
          last_synced_at?: string | null
          refresh_token?: string | null
          selected_year_ids?: number[]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      magister_years: {
        Row: {
          attendance: NonNullable<Json>
          begin_date: string | null
          course_averages: NonNullable<Json>
          courses: NonNullable<Json>
          end_date: string | null
          grades: NonNullable<Json>
          id: string
          label: string
          profile: string | null
          synced_at: string
          user_id: string
          year_id: number
        }
        ComputedFields: never
        Insert: {
          attendance?: NonNullable<Json>
          begin_date?: string | null
          course_averages?: NonNullable<Json>
          courses?: NonNullable<Json>
          end_date?: string | null
          grades?: NonNullable<Json>
          id?: string
          label: string
          profile?: string | null
          synced_at?: string
          user_id: string
          year_id: number
        }
        Update: {
          attendance?: NonNullable<Json>
          begin_date?: string | null
          course_averages?: NonNullable<Json>
          courses?: NonNullable<Json>
          end_date?: string | null
          grades?: NonNullable<Json>
          id?: string
          label?: string
          profile?: string | null
          synced_at?: string
          user_id?: string
          year_id?: number
        }
        Relationships: []
      }
      notes: {
        Row: {
          content: string
          created_at: string
          folder_name: string | null
          id: string
          is_pinned: boolean
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content?: string
          created_at?: string
          folder_name?: string | null
          id?: string
          is_pinned?: boolean
          title?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          content?: string
          created_at?: string
          folder_name?: string | null
          id?: string
          is_pinned?: boolean
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          created_at: string
          file_id: string | null
          group_id: string | null
          group_message_id: string | null
          id: string
          message: string
          read_status: boolean | null
          recipient_id: string
          resource_share_id: string | null
          sender_id: string
          type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_id?: string | null
          group_id?: string | null
          group_message_id?: string | null
          id?: string
          message: string
          read_status?: boolean | null
          recipient_id: string
          resource_share_id?: string | null
          sender_id: string
          type: string
        }
        Update: {
          created_at?: string
          file_id?: string | null
          group_id?: string | null
          group_message_id?: string | null
          id?: string
          message?: string
          read_status?: boolean | null
          recipient_id?: string
          resource_share_id?: string | null
          sender_id?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_file_id_fkey"
            columns: ["file_id"]
            isOneToOne: false
            referencedRelation: "files"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "study_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_group_message_id_fkey"
            columns: ["group_message_id"]
            isOneToOne: false
            referencedRelation: "group_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_resource_share_id_fkey"
            columns: ["resource_share_id"]
            isOneToOne: false
            referencedRelation: "grutto_resource_shares"
            referencedColumns: ["id"]
          },
        ]
      }
      poll_options: {
        Row: {
          id: string
          option_text: string
          poll_id: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          option_text: string
          poll_id: string
          sort_order?: number
        }
        Update: {
          id?: string
          option_text?: string
          poll_id?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "poll_options_poll_id_fkey"
            columns: ["poll_id"]
            isOneToOne: false
            referencedRelation: "polls"
            referencedColumns: ["id"]
          },
        ]
      }
      poll_votes: {
        Row: {
          created_at: string
          id: string
          option_id: string
          poll_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          option_id: string
          poll_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          option_id?: string
          poll_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "poll_votes_option_id_fkey"
            columns: ["option_id"]
            isOneToOne: false
            referencedRelation: "poll_options"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "poll_votes_poll_id_fkey"
            columns: ["poll_id"]
            isOneToOne: false
            referencedRelation: "polls"
            referencedColumns: ["id"]
          },
        ]
      }
      polls: {
        Row: {
          created_at: string
          created_by: string
          group_id: string
          id: string
          question: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          group_id: string
          id?: string
          question: string
        }
        Update: {
          created_at?: string
          created_by?: string
          group_id?: string
          id?: string
          question?: string
        }
        Relationships: [
          {
            foreignKeyName: "polls_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "study_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      post_reactions: {
        Row: {
          created_at: string
          emoji: string
          id: string
          message_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          emoji: string
          id?: string
          message_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          emoji?: string
          id?: string
          message_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_reactions_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "group_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      profile_education: {
        Row: {
          education_profile: string | null
          school_name: string | null
          synced_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          education_profile?: string | null
          school_name?: string | null
          synced_at?: string
          user_id: string
        }
        Update: {
          education_profile?: string | null
          school_name?: string | null
          synced_at?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          banner_url: string | null
          bio: string | null
          created_at: string
          display_name: string | null
          full_name: string
          grutto_plus: boolean
          id: string
          is_private: boolean
          show_education_info: boolean
          sidebar_hidden_items: string[]
          study_goal_minutes: number
          updated_at: string
          user_id: string
          username: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          banner_url?: string | null
          bio?: string | null
          created_at?: string
          display_name?: string | null
          full_name: string
          grutto_plus?: boolean
          id?: string
          is_private?: boolean
          show_education_info?: boolean
          sidebar_hidden_items?: string[]
          study_goal_minutes?: number
          updated_at?: string
          user_id: string
          username: string
        }
        Update: {
          avatar_url?: string | null
          banner_url?: string | null
          bio?: string | null
          created_at?: string
          display_name?: string | null
          full_name?: string
          grutto_plus?: boolean
          id?: string
          is_private?: boolean
          show_education_info?: boolean
          sidebar_hidden_items?: string[]
          study_goal_minutes?: number
          updated_at?: string
          user_id?: string
          username?: string
        }
        Relationships: []
      }
      publication_comments: {
        Row: {
          content: string
          created_at: string
          id: string
          publication_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          id?: string
          publication_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          publication_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "publication_comments_publication_id_fkey"
            columns: ["publication_id"]
            isOneToOne: false
            referencedRelation: "publications"
            referencedColumns: ["id"]
          },
        ]
      }
      publications: {
        Row: {
          content: string | null
          created_at: string
          file_name: string | null
          file_url: string | null
          id: string
          image_url: string | null
          updated_at: string
          user_id: string
          video_url: string | null
        }
        ComputedFields: never
        Insert: {
          content?: string | null
          created_at?: string
          file_name?: string | null
          file_url?: string | null
          id?: string
          image_url?: string | null
          updated_at?: string
          user_id: string
          video_url?: string | null
        }
        Update: {
          content?: string | null
          created_at?: string
          file_name?: string | null
          file_url?: string | null
          id?: string
          image_url?: string | null
          updated_at?: string
          user_id?: string
          video_url?: string | null
        }
        Relationships: []
      }
      scholar_messages: {
        Row: {
          created_at: string
          id: string
          parts: NonNullable<Json>
          role: string
          thread_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          parts: NonNullable<Json>
          role: string
          thread_id: string
        }
        Update: {
          created_at?: string
          id?: string
          parts?: NonNullable<Json>
          role?: string
          thread_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "scholar_messages_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "scholar_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      scholar_threads: {
        Row: {
          created_at: string
          id: string
          mode: string
          title: string
          updated_at: string
          user_id: string
          youtube_video_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          mode?: string
          title?: string
          updated_at?: string
          user_id: string
          youtube_video_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          mode?: string
          title?: string
          updated_at?: string
          user_id?: string
          youtube_video_id?: string | null
        }
        Relationships: []
      }
      spotify_connections: {
        Row: {
          connected_at: string | null
          id: string
          spotify_display_name: string | null
          spotify_email: string | null
          spotify_refresh_token: string | null
          spotify_token: string | null
          spotify_user_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          connected_at?: string | null
          id?: string
          spotify_display_name?: string | null
          spotify_email?: string | null
          spotify_refresh_token?: string | null
          spotify_token?: string | null
          spotify_user_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          connected_at?: string | null
          id?: string
          spotify_display_name?: string | null
          spotify_email?: string | null
          spotify_refresh_token?: string | null
          spotify_token?: string | null
          spotify_user_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      starred_sources: {
        Row: {
          authors: string[] | null
          citation: string | null
          created_at: string
          favicon: string | null
          id: string
          link: string
          published_date: string | null
          source: string
          title: string
          user_id: string
          venue: string | null
        }
        ComputedFields: never
        Insert: {
          authors?: string[] | null
          citation?: string | null
          created_at?: string
          favicon?: string | null
          id?: string
          link: string
          published_date?: string | null
          source?: string
          title: string
          user_id: string
          venue?: string | null
        }
        Update: {
          authors?: string[] | null
          citation?: string | null
          created_at?: string
          favicon?: string | null
          id?: string
          link?: string
          published_date?: string | null
          source?: string
          title?: string
          user_id?: string
          venue?: string | null
        }
        Relationships: []
      }
      story_views: {
        Row: {
          id: string
          story_id: string
          user_id: string
          viewed_at: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          story_id: string
          user_id: string
          viewed_at?: string
        }
        Update: {
          id?: string
          story_id?: string
          user_id?: string
          viewed_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "story_views_story_id_fkey"
            columns: ["story_id"]
            isOneToOne: false
            referencedRelation: "group_stories"
            referencedColumns: ["id"]
          },
        ]
      }
      study_cards: {
        Row: {
          created_at: string
          definition: string
          id: string
          position: number
          set_id: string
          term: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          definition: string
          id?: string
          position?: number
          set_id: string
          term: string
        }
        Update: {
          created_at?: string
          definition?: string
          id?: string
          position?: number
          set_id?: string
          term?: string
        }
        Relationships: [
          {
            foreignKeyName: "study_cards_set_id_fkey"
            columns: ["set_id"]
            isOneToOne: false
            referencedRelation: "study_sets"
            referencedColumns: ["id"]
          },
        ]
      }
      study_groups: {
        Row: {
          avatar_url: string | null
          banner_url: string | null
          bio: string | null
          created_at: string
          id: string
          is_public: boolean | null
          name: string
          owner_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          banner_url?: string | null
          bio?: string | null
          created_at?: string
          id?: string
          is_public?: boolean | null
          name: string
          owner_id: string
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          banner_url?: string | null
          bio?: string | null
          created_at?: string
          id?: string
          is_public?: boolean | null
          name?: string
          owner_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      study_sessions: {
        Row: {
          created_at: string
          duration_minutes: number | null
          elapsed_seconds: number
          ended_at: string | null
          id: string
          is_active: boolean
          is_paused: boolean
          is_pomodoro: boolean
          last_resumed_at: string | null
          started_at: string
          subject_id: string | null
          subject_name: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          duration_minutes?: number | null
          elapsed_seconds?: number
          ended_at?: string | null
          id?: string
          is_active?: boolean
          is_paused?: boolean
          is_pomodoro?: boolean
          last_resumed_at?: string | null
          started_at?: string
          subject_id?: string | null
          subject_name?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          duration_minutes?: number | null
          elapsed_seconds?: number
          ended_at?: string | null
          id?: string
          is_active?: boolean
          is_paused?: boolean
          is_pomodoro?: boolean
          last_resumed_at?: string | null
          started_at?: string
          subject_id?: string | null
          subject_name?: string | null
          user_id?: string
        }
        Relationships: []
      }
      study_set_group_share_members: {
        Row: {
          can_edit: boolean
          created_at: string
          group_share_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          can_edit?: boolean
          created_at?: string
          group_share_id: string
          user_id: string
        }
        Update: {
          can_edit?: boolean
          created_at?: string
          group_share_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "study_set_group_share_members_group_share_id_fkey"
            columns: ["group_share_id"]
            isOneToOne: false
            referencedRelation: "study_set_group_shares"
            referencedColumns: ["id"]
          },
        ]
      }
      study_set_group_shares: {
        Row: {
          group_id: string
          id: string
          set_id: string
          shared_at: string
          shared_by_user_id: string
        }
        ComputedFields: never
        Insert: {
          group_id: string
          id?: string
          set_id: string
          shared_at?: string
          shared_by_user_id: string
        }
        Update: {
          group_id?: string
          id?: string
          set_id?: string
          shared_at?: string
          shared_by_user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "study_set_group_shares_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "study_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "study_set_group_shares_set_id_fkey"
            columns: ["set_id"]
            isOneToOne: false
            referencedRelation: "study_sets"
            referencedColumns: ["id"]
          },
        ]
      }
      study_set_library: {
        Row: {
          added_at: string
          id: string
          last_studied: string | null
          set_id: string
          subject_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          added_at?: string
          id?: string
          last_studied?: string | null
          set_id: string
          subject_id?: string | null
          user_id: string
        }
        Update: {
          added_at?: string
          id?: string
          last_studied?: string | null
          set_id?: string
          subject_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "study_set_library_set_id_fkey"
            columns: ["set_id"]
            isOneToOne: false
            referencedRelation: "study_sets"
            referencedColumns: ["id"]
          },
        ]
      }
      study_set_shares: {
        Row: {
          can_edit: boolean
          id: string
          set_id: string
          share_mode: string
          shared_at: string
          shared_by_user_id: string
          shared_with_user_id: string
          snapshot: Json | null
        }
        ComputedFields: never
        Insert: {
          can_edit?: boolean
          id?: string
          set_id: string
          share_mode?: string
          shared_at?: string
          shared_by_user_id: string
          shared_with_user_id: string
          snapshot?: Json | null
        }
        Update: {
          can_edit?: boolean
          id?: string
          set_id?: string
          share_mode?: string
          shared_at?: string
          shared_by_user_id?: string
          shared_with_user_id?: string
          snapshot?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "study_set_shares_set_id_fkey"
            columns: ["set_id"]
            isOneToOne: false
            referencedRelation: "study_sets"
            referencedColumns: ["id"]
          },
        ]
      }
      study_sets: {
        Row: {
          color: string | null
          created_at: string
          copied_from_set_id: string | null
          description: string | null
          emoji: string | null
          id: string
          is_public: boolean
          method_id: string | null
          owner_id: string
          subject_id: string | null
          textbook_id: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          created_at?: string
          copied_from_set_id?: string | null
          description?: string | null
          emoji?: string | null
          id?: string
          is_public?: boolean
          method_id?: string | null
          owner_id: string
          subject_id?: string | null
          textbook_id?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          color?: string | null
          created_at?: string
          copied_from_set_id?: string | null
          description?: string | null
          emoji?: string | null
          id?: string
          is_public?: boolean
          method_id?: string | null
          owner_id?: string
          subject_id?: string | null
          textbook_id?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "study_sets_copied_from_set_id_fkey"
            columns: ["copied_from_set_id"]
            isOneToOne: false
            referencedRelation: "study_sets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "study_sets_method_id_fkey"
            columns: ["method_id"]
            isOneToOne: false
            referencedRelation: "study_textbook_methods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "study_sets_textbook_id_fkey"
            columns: ["textbook_id"]
            isOneToOne: false
            referencedRelation: "study_textbooks"
            referencedColumns: ["id"]
          },
        ]
      }
      study_textbook_methods: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          method_name: string
          sort_order: number
          source_name: string
          source_url: string
          subject_name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id: string
          is_active?: boolean
          method_name: string
          sort_order?: number
          source_name?: string
          source_url: string
          subject_name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          method_name?: string
          sort_order?: number
          source_name?: string
          source_url?: string
          subject_name?: string
          updated_at?: string
        }
        Relationships: []
      }
      study_textbooks: {
        Row: {
          created_at: string
          edition: string
          education_level: string
          grade_scope: string
          id: string
          is_active: boolean
          method_id: string
          sort_order: number
          source_url: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          edition: string
          education_level: string
          grade_scope: string
          id?: string
          is_active?: boolean
          method_id: string
          sort_order?: number
          source_url: string
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          edition?: string
          education_level?: string
          grade_scope?: string
          id?: string
          is_active?: boolean
          method_id?: string
          sort_order?: number
          source_url?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "study_textbooks_method_id_fkey"
            columns: ["method_id"]
            isOneToOne: false
            referencedRelation: "study_textbook_methods"
            referencedColumns: ["id"]
          },
        ]
      }
      subjects: {
        Row: {
          color: string | null
          created_at: string
          emoji: string | null
          id: string
          name: string
          sort_order: number | null
          source: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          created_at?: string
          emoji?: string | null
          id?: string
          name: string
          sort_order?: number | null
          source?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          color?: string | null
          created_at?: string
          emoji?: string | null
          id?: string
          name?: string
          sort_order?: number | null
          source?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      tasks: {
        Row: {
          add_to_calendar: boolean | null
          completed: boolean
          completed_at: string | null
          created_at: string
          description: string | null
          due_date: string
          due_time: string | null
          id: string
          priority: string
          repeat_end_date: string | null
          repeat_interval: number | null
          repeat_type: string | null
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          add_to_calendar?: boolean | null
          completed?: boolean
          completed_at?: string | null
          created_at?: string
          description?: string | null
          due_date: string
          due_time?: string | null
          id?: string
          priority?: string
          repeat_end_date?: string | null
          repeat_interval?: number | null
          repeat_type?: string | null
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          add_to_calendar?: boolean | null
          completed?: boolean
          completed_at?: string | null
          created_at?: string
          description?: string | null
          due_date?: string
          due_time?: string | null
          id?: string
          priority?: string
          repeat_end_date?: string | null
          repeat_interval?: number | null
          repeat_type?: string | null
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      youtube_channels: {
        Row: {
          created_at: string
          id: string
          name: string
          sort_order: number
          subject_names: string[]
          updated_at: string
          youtube_channel_id: string | null
          youtube_url: string
          youtube_username: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          sort_order?: number
          subject_names?: string[]
          updated_at?: string
          youtube_channel_id?: string | null
          youtube_url: string
          youtube_username?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          sort_order?: number
          subject_names?: string[]
          updated_at?: string
          youtube_channel_id?: string | null
          youtube_url?: string
          youtube_username?: string | null
        }
        Relationships: []
      }
      youtube_topic_rules: {
        Row: {
          channel_id: string | null
          created_at: string
          id: string
          keyword: string | null
          scope: string
          subject_id: string | null
          updated_at: string
          user_id: string
          video_id: string | null
        }
        ComputedFields: never
        Insert: {
          channel_id?: string | null
          created_at?: string
          id?: string
          keyword?: string | null
          scope?: string
          subject_id?: string | null
          updated_at?: string
          user_id: string
          video_id?: string | null
        }
        Update: {
          channel_id?: string | null
          created_at?: string
          id?: string
          keyword?: string | null
          scope?: string
          subject_id?: string | null
          updated_at?: string
          user_id?: string
          video_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "youtube_topic_rules_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "youtube_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "youtube_topic_rules_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      can_edit_study_set: { Args: { p_set_id: string }; Returns: boolean }
      save_public_study_set_copy: { Args: { p_source_set_id: string }; Returns: string }
      sync_study_set_copies: { Args: { p_source_set_id: string }; Returns: number }
      can_view_profile: {
        Args: { p_profile_user_id: string }
        Returns: boolean
      }
      consume_login_attempt: { Args: { bucket_key: string }; Returns: boolean }
      ensure_grutto_information_membership: {
        Args: { p_user_id: string }
        Returns: undefined
      }
      get_follow_counts: {
        Args: { p_user_id: string }
        Returns: {
          follower_count: number
          following_count: number
        }[]
      }
      get_my_pending_study_group_invites: {
        Args: Record<PropertyKey, never>
        Returns: {
          group_avatar_url: string
          group_id: string
          group_name: string
          invitation_id: string
          invited_by: string
          inviter_display_name: string
          inviter_full_name: string
          inviter_username: string
          request_type: string
        }[]
      }
      get_study_set_live_participants: {
        Args: { p_set_ids: string[] }
        Returns: {
          avatar_url: string
          can_edit: boolean
          display_name: string
          full_name: string
          set_id: string
          user_id: string
          username: string
        }[]
      }
      has_live_study_set_group_access: {
        Args: { p_set_id: string }
        Returns: boolean
      }
      is_group_member: {
        Args: { _group_id: string; _user_id: string }
        Returns: boolean
      }
      is_group_owner: {
        Args: { _group_id: string; _user_id: string }
        Returns: boolean
      }
      is_study_set_group_share_owner: {
        Args: { p_group_share_id: string }
        Returns: boolean
      }
      is_study_set_owner: { Args: { p_set_id: string }; Returns: boolean }
      is_username_available: { Args: { p_username: string }; Returns: boolean }
      match_ai_knowledge: {
        Args: {
          filter_category?: string
          match_count?: number
          query_embedding: string
          query_text: string
        }
        Returns: {
          category: string
          content: string
          id: string
          metadata: Json
          similarity: number
          slug: string
          source_path: string
          source_type: string
          source_url: string
          text_rank: number
          title: string
        }[]
      }
      match_or_create_shared_subject: {
        Args: {
          p_subject_emoji?: string
          p_subject_name: string
          p_user_id: string
        }
        Returns: string
      }
      normalize_shared_subject_name: {
        Args: { p_name: string }
        Returns: string
      }
      respond_to_follow_request: {
        Args: { p_accept: boolean; p_request_id: string }
        Returns: undefined
      }
      respond_to_study_group_invite: {
        Args: { p_accept: boolean; p_invitation_id: string }
        Returns: {
          group_id: string
          group_name: string
          invited_by: string
          new_status: string
        }[]
      }
      revoke_study_set_live_edit: {
        Args: { p_set_id: string; p_user_id: string }
        Returns: undefined
      }
      search_profiles_for_group_invite: {
        Args: { p_limit?: number; p_query: string }
        Returns: {
          avatar_url: string
          display_name: string
          full_name: string
          user_id: string
          username: string
        }[]
      }
      share_study_set_to_group: {
        Args: { p_group_id: string; p_set_id: string }
        Returns: string
      }
      shared_subject_name_distance: {
        Args: { a: string; b: string }
        Returns: number
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
