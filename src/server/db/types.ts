// Database types for supabase/migrations. Written by hand in the shape that
// `pnpm db:types` (supabase gen types typescript --local) produces; once a local
// Supabase stack is running, regenerate this file with that command.

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Level = "beginner" | "intermediate" | "advanced";
export type PlanStatus = "active" | "paused" | "completed" | "abandoned";
export type ActivityType = "video" | "quiz" | "rest" | "freeze";
export type QuizKind = "section" | "on_demand";

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          timezone: string;
          daily_study_minutes: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          timezone?: string;
          daily_study_minutes?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          timezone?: string;
          daily_study_minutes?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      playlists: {
        Row: {
          id: string;
          youtube_playlist_id: string;
          title: string;
          channel_title: string | null;
          video_count: number;
          total_duration_seconds: number;
          fetched_at: string;
        };
        Insert: {
          id?: string;
          youtube_playlist_id: string;
          title: string;
          channel_title?: string | null;
          video_count?: number;
          total_duration_seconds?: number;
          fetched_at?: string;
        };
        Update: {
          id?: string;
          youtube_playlist_id?: string;
          title?: string;
          channel_title?: string | null;
          video_count?: number;
          total_duration_seconds?: number;
          fetched_at?: string;
        };
        Relationships: [];
      };
      videos: {
        Row: {
          id: string;
          playlist_id: string;
          youtube_video_id: string;
          title: string;
          duration_seconds: number;
          position: number;
          fetched_at: string;
        };
        Insert: {
          id?: string;
          playlist_id: string;
          youtube_video_id: string;
          title: string;
          duration_seconds: number;
          position: number;
          fetched_at?: string;
        };
        Update: {
          id?: string;
          playlist_id?: string;
          youtube_video_id?: string;
          title?: string;
          duration_seconds?: number;
          position?: number;
          fetched_at?: string;
        };
        Relationships: [];
      };
      plans: {
        Row: {
          id: string;
          user_id: string;
          playlist_id: string;
          subject: string;
          level: Level;
          start_date: string;
          duration_days: number;
          daily_minutes: number;
          status: PlanStatus;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          playlist_id: string;
          subject: string;
          level: Level;
          start_date: string;
          duration_days: number;
          daily_minutes: number;
          status?: PlanStatus;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          playlist_id?: string;
          subject?: string;
          level?: Level;
          start_date?: string;
          duration_days?: number;
          daily_minutes?: number;
          status?: PlanStatus;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      sections: {
        Row: { id: string; plan_id: string; name: string; position: number };
        Insert: { id?: string; plan_id: string; name: string; position: number };
        Update: { id?: string; plan_id?: string; name?: string; position?: number };
        Relationships: [];
      };
      section_videos: {
        Row: { section_id: string; video_id: string; position: number };
        Insert: { section_id: string; video_id: string; position: number };
        Update: { section_id?: string; video_id?: string; position?: number };
        Relationships: [];
      };
      day_goals: {
        Row: {
          id: string;
          plan_id: string;
          section_id: string | null;
          goal_date: string;
          is_buffer_day: boolean;
          quiz_section_id: string | null;
        };
        Insert: {
          id?: string;
          plan_id: string;
          section_id?: string | null;
          goal_date: string;
          is_buffer_day?: boolean;
          quiz_section_id?: string | null;
        };
        Update: {
          id?: string;
          plan_id?: string;
          section_id?: string | null;
          goal_date?: string;
          is_buffer_day?: boolean;
          quiz_section_id?: string | null;
        };
        Relationships: [];
      };
      day_goal_videos: {
        Row: {
          id: string;
          day_goal_id: string;
          video_id: string;
          position: number;
          start_seconds: number | null;
          end_seconds: number | null;
        };
        Insert: {
          id?: string;
          day_goal_id: string;
          video_id: string;
          position: number;
          start_seconds?: number | null;
          end_seconds?: number | null;
        };
        Update: {
          id?: string;
          day_goal_id?: string;
          video_id?: string;
          position?: number;
          start_seconds?: number | null;
          end_seconds?: number | null;
        };
        Relationships: [];
      };
      progress: {
        Row: {
          user_id: string;
          video_id: string;
          plan_id: string;
          watched_seconds: number;
          completed_at: string | null;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          video_id: string;
          plan_id: string;
          watched_seconds?: number;
          completed_at?: string | null;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          video_id?: string;
          plan_id?: string;
          watched_seconds?: number;
          completed_at?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      notes: {
        Row: {
          id: string;
          user_id: string;
          video_id: string;
          plan_id: string;
          content: Json;
          referenced_timestamps: number[];
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          video_id: string;
          plan_id: string;
          content?: Json;
          referenced_timestamps?: number[];
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          video_id?: string;
          plan_id?: string;
          content?: Json;
          referenced_timestamps?: number[];
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      quizzes: {
        Row: {
          id: string;
          playlist_id: string;
          section_key: string;
          section_name: string;
          model: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          playlist_id: string;
          section_key: string;
          section_name: string;
          model: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          playlist_id?: string;
          section_key?: string;
          section_name?: string;
          model?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      questions: {
        Row: {
          id: string;
          quiz_id: string;
          source_video_id: string;
          timestamp_seconds: number;
          question: string;
          options: Json;
          correct_index: number;
          explanation: string;
          position: number;
        };
        Insert: {
          id?: string;
          quiz_id: string;
          source_video_id: string;
          timestamp_seconds?: number;
          question: string;
          options: Json;
          correct_index: number;
          explanation: string;
          position: number;
        };
        Update: {
          id?: string;
          quiz_id?: string;
          source_video_id?: string;
          timestamp_seconds?: number;
          question?: string;
          options?: Json;
          correct_index?: number;
          explanation?: string;
          position?: number;
        };
        Relationships: [];
      };
      quiz_attempts: {
        Row: {
          id: string;
          user_id: string;
          quiz_id: string;
          plan_id: string;
          kind: QuizKind;
          answers: Json;
          score: number;
          total: number;
          taken_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          quiz_id: string;
          plan_id: string;
          kind: QuizKind;
          answers: Json;
          score: number;
          total: number;
          taken_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          quiz_id?: string;
          plan_id?: string;
          kind?: QuizKind;
          answers?: Json;
          score?: number;
          total?: number;
          taken_at?: string;
        };
        Relationships: [];
      };
      question_reports: {
        Row: {
          id: string;
          user_id: string;
          question_id: string;
          reason: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          question_id: string;
          reason?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          question_id?: string;
          reason?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      streak_days: {
        Row: { user_id: string; day: string; activity: ActivityType; created_at: string };
        Insert: { user_id: string; day: string; activity: ActivityType; created_at?: string };
        Update: { user_id?: string; day?: string; activity?: ActivityType; created_at?: string };
        Relationships: [];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      owns_plan: { Args: { p_plan_id: string }; Returns: boolean };
      owns_section: { Args: { p_section_id: string }; Returns: boolean };
      owns_day_goal: { Args: { p_day_goal_id: string }; Returns: boolean };
    };
    Enums: {
      level: Level;
      plan_status: PlanStatus;
      activity_type: ActivityType;
      quiz_kind: QuizKind;
    };
    CompositeTypes: { [_ in never]: never };
  };
};

export type Tables<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Row"];
export type TablesInsert<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Insert"];
export type TablesUpdate<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Update"];
