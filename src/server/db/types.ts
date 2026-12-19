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
    PostgrestVersion: "17.1"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      day_goal_videos: {
        Row: {
          day_goal_id: string
          end_seconds: number | null
          id: string
          position: number
          start_seconds: number | null
          video_id: string
        }
        ComputedFields: never
        Insert: {
          day_goal_id: string
          end_seconds?: number | null
          id?: string
          position: number
          start_seconds?: number | null
          video_id: string
        }
        Update: {
          day_goal_id?: string
          end_seconds?: number | null
          id?: string
          position?: number
          start_seconds?: number | null
          video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "day_goal_videos_day_goal_id_fkey"
            columns: ["day_goal_id"]
            isOneToOne: false
            referencedRelation: "day_goals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "day_goal_videos_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "videos"
            referencedColumns: ["id"]
          },
        ]
      }
      day_goals: {
        Row: {
          goal_date: string
          id: string
          is_buffer_day: boolean
          plan_id: string
          quiz_section_id: string | null
          section_id: string | null
        }
        ComputedFields: never
        Insert: {
          goal_date: string
          id?: string
          is_buffer_day?: boolean
          plan_id: string
          quiz_section_id?: string | null
          section_id?: string | null
        }
        Update: {
          goal_date?: string
          id?: string
          is_buffer_day?: boolean
          plan_id?: string
          quiz_section_id?: string | null
          section_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "day_goals_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "day_goals_quiz_section_id_fkey"
            columns: ["quiz_section_id"]
            isOneToOne: false
            referencedRelation: "sections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "day_goals_section_id_fkey"
            columns: ["section_id"]
            isOneToOne: false
            referencedRelation: "sections"
            referencedColumns: ["id"]
          },
        ]
      }
      notes: {
        Row: {
          content: NonNullable<Json>
          created_at: string
          id: string
          plan_id: string
          referenced_timestamps: number[]
          updated_at: string
          user_id: string
          video_id: string
        }
        ComputedFields: never
        Insert: {
          content?: NonNullable<Json>
          created_at?: string
          id?: string
          plan_id: string
          referenced_timestamps?: number[]
          updated_at?: string
          user_id: string
          video_id: string
        }
        Update: {
          content?: NonNullable<Json>
          created_at?: string
          id?: string
          plan_id?: string
          referenced_timestamps?: number[]
          updated_at?: string
          user_id?: string
          video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notes_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notes_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "videos"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_creations: {
        Row: {
          created_at: string
          id: number
          plan_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: never
          plan_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: never
          plan_id?: string
          user_id?: string
        }
        Relationships: []
      }
      plan_status_changes: {
        Row: {
          changed_at: string
          changed_on: string
          id: string
          plan_id: string
          seq: number
          status: Database["public"]["Enums"]["plan_status"]
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          changed_on: string
          id?: string
          plan_id: string
          seq?: never
          status: Database["public"]["Enums"]["plan_status"]
        }
        Update: {
          changed_at?: string
          changed_on?: string
          id?: string
          plan_id?: string
          seq?: never
          status?: Database["public"]["Enums"]["plan_status"]
        }
        Relationships: [
          {
            foreignKeyName: "plan_status_changes_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
        ]
      }
      plans: {
        Row: {
          created_at: string
          daily_minutes: number
          duration_days: number
          id: string
          level: Database["public"]["Enums"]["level"]
          playlist_id: string
          start_date: string
          status: Database["public"]["Enums"]["plan_status"]
          subject: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          daily_minutes: number
          duration_days: number
          id?: string
          level: Database["public"]["Enums"]["level"]
          playlist_id: string
          start_date: string
          status?: Database["public"]["Enums"]["plan_status"]
          subject: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          daily_minutes?: number
          duration_days?: number
          id?: string
          level?: Database["public"]["Enums"]["level"]
          playlist_id?: string
          start_date?: string
          status?: Database["public"]["Enums"]["plan_status"]
          subject?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "plans_playlist_id_fkey"
            columns: ["playlist_id"]
            isOneToOne: false
            referencedRelation: "playlists"
            referencedColumns: ["id"]
          },
        ]
      }
      playlists: {
        Row: {
          channel_title: string | null
          fetched_at: string
          id: string
          title: string
          total_duration_seconds: number
          video_count: number
          youtube_playlist_id: string
        }
        ComputedFields: never
        Insert: {
          channel_title?: string | null
          fetched_at?: string
          id?: string
          title: string
          total_duration_seconds?: number
          video_count?: number
          youtube_playlist_id: string
        }
        Update: {
          channel_title?: string | null
          fetched_at?: string
          id?: string
          title?: string
          total_duration_seconds?: number
          video_count?: number
          youtube_playlist_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          daily_study_minutes: number
          id: string
          timezone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          daily_study_minutes?: number
          id: string
          timezone?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          daily_study_minutes?: number
          id?: string
          timezone?: string
          updated_at?: string
        }
        Relationships: []
      }
      progress: {
        Row: {
          completed_at: string | null
          completed_on: string | null
          plan_id: string
          position_seconds: number
          updated_at: string
          user_id: string
          video_id: string
          watched_seconds: number
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          completed_on?: string | null
          plan_id: string
          position_seconds?: number
          updated_at?: string
          user_id: string
          video_id: string
          watched_seconds?: number
        }
        Update: {
          completed_at?: string | null
          completed_on?: string | null
          plan_id?: string
          position_seconds?: number
          updated_at?: string
          user_id?: string
          video_id?: string
          watched_seconds?: number
        }
        Relationships: [
          {
            foreignKeyName: "progress_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "progress_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "videos"
            referencedColumns: ["id"]
          },
        ]
      }
      question_reports: {
        Row: {
          created_at: string
          id: string
          question_id: string
          reason: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          question_id: string
          reason?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          question_id?: string
          reason?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "question_reports_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "questions"
            referencedColumns: ["id"]
          },
        ]
      }
      questions: {
        Row: {
          correct_index: number
          explanation: string
          id: string
          options: NonNullable<Json>
          position: number
          question: string
          quiz_id: string
          source_video_id: string
          timestamp_seconds: number
        }
        ComputedFields: never
        Insert: {
          correct_index: number
          explanation: string
          id?: string
          options: NonNullable<Json>
          position: number
          question: string
          quiz_id: string
          source_video_id: string
          timestamp_seconds?: number
        }
        Update: {
          correct_index?: number
          explanation?: string
          id?: string
          options?: NonNullable<Json>
          position?: number
          question?: string
          quiz_id?: string
          source_video_id?: string
          timestamp_seconds?: number
        }
        Relationships: [
          {
            foreignKeyName: "questions_quiz_id_fkey"
            columns: ["quiz_id"]
            isOneToOne: false
            referencedRelation: "quizzes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "questions_source_video_id_fkey"
            columns: ["source_video_id"]
            isOneToOne: false
            referencedRelation: "videos"
            referencedColumns: ["id"]
          },
        ]
      }
      quiz_attempts: {
        Row: {
          answers: NonNullable<Json>
          id: string
          kind: Database["public"]["Enums"]["quiz_kind"]
          plan_id: string
          quiz_id: string
          score: number
          taken_at: string
          total: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          answers: NonNullable<Json>
          id?: string
          kind: Database["public"]["Enums"]["quiz_kind"]
          plan_id: string
          quiz_id: string
          score: number
          taken_at?: string
          total: number
          user_id: string
        }
        Update: {
          answers?: NonNullable<Json>
          id?: string
          kind?: Database["public"]["Enums"]["quiz_kind"]
          plan_id?: string
          quiz_id?: string
          score?: number
          taken_at?: string
          total?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "quiz_attempts_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quiz_attempts_quiz_id_fkey"
            columns: ["quiz_id"]
            isOneToOne: false
            referencedRelation: "quizzes"
            referencedColumns: ["id"]
          },
        ]
      }
      quizzes: {
        Row: {
          created_at: string
          id: string
          model: string
          playlist_id: string
          section_key: string
          section_name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          model: string
          playlist_id: string
          section_key: string
          section_name: string
        }
        Update: {
          created_at?: string
          id?: string
          model?: string
          playlist_id?: string
          section_key?: string
          section_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "quizzes_playlist_id_fkey"
            columns: ["playlist_id"]
            isOneToOne: false
            referencedRelation: "playlists"
            referencedColumns: ["id"]
          },
        ]
      }
      section_videos: {
        Row: {
          position: number
          section_id: string
          video_id: string
        }
        ComputedFields: never
        Insert: {
          position: number
          section_id: string
          video_id: string
        }
        Update: {
          position?: number
          section_id?: string
          video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "section_videos_section_id_fkey"
            columns: ["section_id"]
            isOneToOne: false
            referencedRelation: "sections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "section_videos_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "videos"
            referencedColumns: ["id"]
          },
        ]
      }
      sections: {
        Row: {
          id: string
          name: string
          plan_id: string
          position: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          name: string
          plan_id: string
          position: number
        }
        Update: {
          id?: string
          name?: string
          plan_id?: string
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: "sections_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
        ]
      }
      streak_days: {
        Row: {
          activity: Database["public"]["Enums"]["activity_type"]
          created_at: string
          day: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          activity: Database["public"]["Enums"]["activity_type"]
          created_at?: string
          day: string
          user_id: string
        }
        Update: {
          activity?: Database["public"]["Enums"]["activity_type"]
          created_at?: string
          day?: string
          user_id?: string
        }
        Relationships: []
      }
      videos: {
        Row: {
          duration_seconds: number
          fetched_at: string
          id: string
          playlist_id: string
          position: number
          title: string
          youtube_video_id: string
        }
        ComputedFields: never
        Insert: {
          duration_seconds: number
          fetched_at?: string
          id?: string
          playlist_id: string
          position: number
          title: string
          youtube_video_id: string
        }
        Update: {
          duration_seconds?: number
          fetched_at?: string
          id?: string
          playlist_id?: string
          position?: number
          title?: string
          youtube_video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "videos_playlist_id_fkey"
            columns: ["playlist_id"]
            isOneToOne: false
            referencedRelation: "playlists"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      [_ in never]: never
    }
    Enums: {
      activity_type: "video" | "quiz" | "rest" | "freeze"
      level: "beginner" | "intermediate" | "advanced"
      plan_status: "active" | "paused" | "completed" | "abandoned"
      quiz_kind: "section" | "on_demand"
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
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      activity_type: ["video", "quiz", "rest", "freeze"],
      level: ["beginner", "intermediate", "advanced"],
      plan_status: ["active", "paused", "completed", "abandoned"],
      quiz_kind: ["section", "on_demand"],
    },
  },
} as const
