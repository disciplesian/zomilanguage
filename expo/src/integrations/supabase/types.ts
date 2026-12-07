/* eslint-disable */
// AUTO-GENERATED — DO NOT EDIT
// Run migrations to regenerate.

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
    PostgrestVersion: "14.15"
  }
  public: {
    Tables: {
      admin_audit_log: {
        Row: {
          action: string
          created_at: string
          details: NonNullable<Json>
          email: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          details?: NonNullable<Json>
          email?: string
          id?: string
          user_id: string
        }
        Update: {
          action?: string
          created_at?: string
          details?: NonNullable<Json>
          email?: string
          id?: string
          user_id?: string
        }
        Relationships: []
      }
      announcements: {
        Row: {
          body: string
          created_at: string
          created_by: string
          ends_at: string | null
          id: string
          platform: string
          starts_at: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          created_by: string
          ends_at?: string | null
          id?: string
          platform?: string
          starts_at?: string
          title: string
          updated_at?: string
        }
        Update: {
          body?: string
          created_at?: string
          created_by?: string
          ends_at?: string | null
          id?: string
          platform?: string
          starts_at?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      anonymous_usage: {
        Row: {
          anonymous_id: string
          updated_at: string
          words_used: number
        }
        ComputedFields: never
        Insert: {
          anonymous_id: string
          updated_at?: string
          words_used?: number
        }
        Update: {
          anonymous_id?: string
          updated_at?: string
          words_used?: number
        }
        Relationships: []
      }
      backend_config: {
        Row: {
          key: string
          value: string
        }
        ComputedFields: never
        Insert: {
          key: string
          value: string
        }
        Update: {
          key?: string
          value?: string
        }
        Relationships: []
      }
      blocked_clients: {
        Row: {
          created_at: string
          kind: string
          note: string
          value: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          kind?: string
          note?: string
          value: string
        }
        Update: {
          created_at?: string
          kind?: string
          note?: string
          value?: string
        }
        Relationships: []
      }
      client_problems: {
        Row: {
          app_version: string
          count: number
          day: string
          first_seen: string
          kind: string
          last_seen: string
          platform: string
          screen: string
          signature: string
        }
        ComputedFields: never
        Insert: {
          app_version: string
          count?: number
          day: string
          first_seen?: string
          kind: string
          last_seen?: string
          platform: string
          screen?: string
          signature: string
        }
        Update: {
          app_version?: string
          count?: number
          day?: string
          first_seen?: string
          kind?: string
          last_seen?: string
          platform?: string
          screen?: string
          signature?: string
        }
        Relationships: []
      }
      dictionary_dataset: {
        Row: {
          count: number
          file_name: string | null
          id: string
          note: string | null
          payload: Json | null
          updated_at: string
          updated_by: string
          version: number
        }
        ComputedFields: never
        Insert: {
          count?: number
          file_name?: string | null
          id: string
          note?: string | null
          payload?: Json | null
          updated_at?: string
          updated_by?: string
          version?: number
        }
        Update: {
          count?: number
          file_name?: string | null
          id?: string
          note?: string | null
          payload?: Json | null
          updated_at?: string
          updated_by?: string
          version?: number
        }
        Relationships: []
      }
      dictionary_imports: {
        Row: {
          created_at: string
          created_by: string
          file_name: string
          id: string
          kind: string
          note: string
          status: string
          total_rows: number
          version: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          file_name?: string
          id?: string
          kind?: string
          note?: string
          status?: string
          total_rows?: number
          version: number
        }
        Update: {
          created_at?: string
          created_by?: string
          file_name?: string
          id?: string
          kind?: string
          note?: string
          status?: string
          total_rows?: number
          version?: number
        }
        Relationships: []
      }
      document_settings: {
        Row: {
          id: number
          max_words: number
          updated_at: string
          updated_by: string
          weekly_limit: number
        }
        ComputedFields: never
        Insert: {
          id?: number
          max_words?: number
          updated_at?: string
          updated_by?: string
          weekly_limit?: number
        }
        Update: {
          id?: number
          max_words?: number
          updated_at?: string
          updated_by?: string
          weekly_limit?: number
        }
        Relationships: []
      }
      document_usage: {
        Row: {
          count: number
          user_id: string
          week_start: string
          words: number
        }
        ComputedFields: never
        Insert: {
          count?: number
          user_id: string
          week_start: string
          words?: number
        }
        Update: {
          count?: number
          user_id?: string
          week_start?: string
          words?: number
        }
        Relationships: []
      }
      document_user_limits: {
        Row: {
          updated_at: string
          updated_by: string
          user_id: string
          weekly_limit: number
        }
        ComputedFields: never
        Insert: {
          updated_at?: string
          updated_by?: string
          user_id: string
          weekly_limit: number
        }
        Update: {
          updated_at?: string
          updated_by?: string
          user_id?: string
          weekly_limit?: number
        }
        Relationships: []
      }
      feedback: {
        Row: {
          app_version: string | null
          contact_email: string
          content: string
          created_at: string
          device_info: string | null
          email_attempts: number
          emailed: boolean
          handled_at: string | null
          handled_by: string | null
          id: string
          replied_at: string | null
          replied_by: string | null
          reply: string
          staff_note: string
          status: string
          title: string
          type: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          app_version?: string | null
          contact_email?: string
          content: string
          created_at?: string
          device_info?: string | null
          email_attempts?: number
          emailed?: boolean
          handled_at?: string | null
          handled_by?: string | null
          id?: string
          replied_at?: string | null
          replied_by?: string | null
          reply?: string
          staff_note?: string
          status?: string
          title: string
          type: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          app_version?: string | null
          contact_email?: string
          content?: string
          created_at?: string
          device_info?: string | null
          email_attempts?: number
          emailed?: boolean
          handled_at?: string | null
          handled_by?: string | null
          id?: string
          replied_at?: string | null
          replied_by?: string | null
          reply?: string
          staff_note?: string
          status?: string
          title?: string
          type?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      gemini_usage_daily: {
        Row: {
          by_model: NonNullable<Json>
          day: string
          errors: number
          output_tokens: number
          prompt_tokens: number
          requests: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          by_model?: NonNullable<Json>
          day: string
          errors?: number
          output_tokens?: number
          prompt_tokens?: number
          requests?: number
          updated_at?: string
        }
        Update: {
          by_model?: NonNullable<Json>
          day?: string
          errors?: number
          output_tokens?: number
          prompt_tokens?: number
          requests?: number
          updated_at?: string
        }
        Relationships: []
      }
      missing_words: {
        Row: {
          dismissed: boolean
          first_seen: string
          hits: number
          last_seen: string
          source_lang: string
          word: string
        }
        ComputedFields: never
        Insert: {
          dismissed?: boolean
          first_seen?: string
          hits?: number
          last_seen?: string
          source_lang: string
          word: string
        }
        Update: {
          dismissed?: boolean
          first_seen?: string
          hits?: number
          last_seen?: string
          source_lang?: string
          word?: string
        }
        Relationships: []
      }
      moderation_action: {
        Row: {
          action: string
          created_at: string
          id: string
          moderator_id: string
          reason: string | null
          target_id: string
          target_type: string
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          id?: string
          moderator_id: string
          reason?: string | null
          target_id: string
          target_type: string
        }
        Update: {
          action?: string
          created_at?: string
          id?: string
          moderator_id?: string
          reason?: string | null
          target_id?: string
          target_type?: string
        }
        Relationships: []
      }
      portal_users: {
        Row: {
          created_at: string
          email: string
          name: string | null
          requested_at: string | null
          role: string
          user_id: string
          verification_reason: string
          verification_status: string
          verified: boolean
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string
          name?: string | null
          requested_at?: string | null
          role?: string
          user_id: string
          verification_reason?: string
          verification_status?: string
          verified?: boolean
        }
        Update: {
          created_at?: string
          email?: string
          name?: string | null
          requested_at?: string | null
          role?: string
          user_id?: string
          verification_reason?: string
          verification_status?: string
          verified?: boolean
        }
        Relationships: []
      }
      shared_translations: {
        Row: {
          confidence: number
          created_at: string
          id: string
          model: string | null
          share_id: string
          source_language: string
          source_text: string
          target_language: string
          translated_text: string
        }
        ComputedFields: never
        Insert: {
          confidence?: number
          created_at?: string
          id?: string
          model?: string | null
          share_id: string
          source_language?: string
          source_text: string
          target_language?: string
          translated_text: string
        }
        Update: {
          confidence?: number
          created_at?: string
          id?: string
          model?: string | null
          share_id?: string
          source_language?: string
          source_text?: string
          target_language?: string
          translated_text?: string
        }
        Relationships: []
      }
      staff_push_devices: {
        Row: {
          device_token: string
          enabled: boolean
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          device_token: string
          enabled?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          device_token?: string
          enabled?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      translation_corrections: {
        Row: {
          created_at: string
          created_by: string
          id: number
          note: string
          source_key: string
          source_lang: string
          source_text: string
          target_lang: string
          translation: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          id?: number
          note?: string
          source_key: string
          source_lang: string
          source_text: string
          target_lang: string
          translation: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: number
          note?: string
          source_key?: string
          source_lang?: string
          source_text?: string
          target_lang?: string
          translation?: string
          updated_at?: string
        }
        Relationships: []
      }
      translation_history: {
        Row: {
          created_at: string
          file_name: string | null
          file_thumbnail: string | null
          id: string
          is_favorite: boolean
          source_language: string
          source_text: string
          target_language: string
          translated_text: string
          translation_type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_name?: string | null
          file_thumbnail?: string | null
          id?: string
          is_favorite?: boolean
          source_language?: string
          source_text: string
          target_language?: string
          translated_text: string
          translation_type?: string
          user_id: string
        }
        Update: {
          created_at?: string
          file_name?: string | null
          file_thumbnail?: string | null
          id?: string
          is_favorite?: boolean
          source_language?: string
          source_text?: string
          target_language?: string
          translated_text?: string
          translation_type?: string
          user_id?: string
        }
        Relationships: []
      }
      translation_logs: {
        Row: {
          confidence: number
          created_at: string
          id: string
          model: string | null
          source_text: string
          target_language: string
          translated_text: string
          user_id: string
          word_count: number
        }
        ComputedFields: never
        Insert: {
          confidence?: number
          created_at?: string
          id?: string
          model?: string | null
          source_text: string
          target_language?: string
          translated_text: string
          user_id: string
          word_count?: number
        }
        Update: {
          confidence?: number
          created_at?: string
          id?: string
          model?: string | null
          source_text?: string
          target_language?: string
          translated_text?: string
          user_id?: string
          word_count?: number
        }
        Relationships: []
      }
      translation_reports: {
        Row: {
          created_at: string
          handled_at: string | null
          handled_by: string | null
          id: string
          reason: string
          reporter_id: string
          signed_in: boolean
          source_lang: string
          source_text: string
          status: string
          target_lang: string
          translated_text: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          handled_at?: string | null
          handled_by?: string | null
          id?: string
          reason?: string
          reporter_id: string
          signed_in?: boolean
          source_lang?: string
          source_text: string
          status?: string
          target_lang?: string
          translated_text: string
        }
        Update: {
          created_at?: string
          handled_at?: string | null
          handled_by?: string | null
          id?: string
          reason?: string
          reporter_id?: string
          signed_in?: boolean
          source_lang?: string
          source_text?: string
          status?: string
          target_lang?: string
          translated_text?: string
        }
        Relationships: []
      }
      translation_sources_daily: {
        Row: {
          count: number
          day: string
          kind: string
          words_total: number
          words_verified: number
        }
        ComputedFields: never
        Insert: {
          count?: number
          day: string
          kind: string
          words_total?: number
          words_verified?: number
        }
        Update: {
          count?: number
          day?: string
          kind?: string
          words_total?: number
          words_verified?: number
        }
        Relationships: []
      }
      user_collections: {
        Row: {
          data: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          data?: NonNullable<Json>
          updated_at?: string
          user_id: string
        }
        Update: {
          data?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_documents: {
        Row: {
          created_at: string
          id: string
          section_count: number
          sections: NonNullable<Json>
          sections_done: number
          source_lang: string
          status: string
          target_lang: string
          title: string
          updated_at: string
          user_id: string
          word_count: number
          words_total: number
          words_verified: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          section_count?: number
          sections?: NonNullable<Json>
          sections_done?: number
          source_lang: string
          status?: string
          target_lang: string
          title?: string
          updated_at?: string
          user_id: string
          word_count?: number
          words_total?: number
          words_verified?: number
        }
        Update: {
          created_at?: string
          id?: string
          section_count?: number
          sections?: NonNullable<Json>
          sections_done?: number
          source_lang?: string
          status?: string
          target_lang?: string
          title?: string
          updated_at?: string
          user_id?: string
          word_count?: number
          words_total?: number
          words_verified?: number
        }
        Relationships: []
      }
      user_learning: {
        Row: {
          progress: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          progress?: NonNullable<Json>
          updated_at?: string
          user_id: string
        }
        Update: {
          progress?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_stats: {
        Row: {
          contributions_count: number
          points: number
          posts_count: number
          replies_count: number
          translations_count: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          contributions_count?: number
          points?: number
          posts_count?: number
          replies_count?: number
          translations_count?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          contributions_count?: number
          points?: number
          posts_count?: number
          replies_count?: number
          translations_count?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_sync: {
        Row: {
          deleted: NonNullable<Json>
          glossary: NonNullable<Json>
          translations: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          deleted?: NonNullable<Json>
          glossary?: NonNullable<Json>
          translations?: NonNullable<Json>
          updated_at?: string
          user_id: string
        }
        Update: {
          deleted?: NonNullable<Json>
          glossary?: NonNullable<Json>
          translations?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      word_contribution: {
        Row: {
          category: string | null
          created_at: string
          dialect_specific: string | null
          english: string
          example: string | null
          id: string
          moderator_id: string | null
          moderator_note: string | null
          part_of_speech: string | null
          pronunciation: string | null
          status: string
          updated_at: string
          user_id: string
          votes: number
          zomi: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_at?: string
          dialect_specific?: string | null
          english: string
          example?: string | null
          id?: string
          moderator_id?: string | null
          moderator_note?: string | null
          part_of_speech?: string | null
          pronunciation?: string | null
          status?: string
          updated_at?: string
          user_id: string
          votes?: number
          zomi: string
        }
        Update: {
          category?: string | null
          created_at?: string
          dialect_specific?: string | null
          english?: string
          example?: string | null
          id?: string
          moderator_id?: string | null
          moderator_note?: string | null
          part_of_speech?: string | null
          pronunciation?: string | null
          status?: string
          updated_at?: string
          user_id?: string
          votes?: number
          zomi?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_audit_log: {
        Args: { p_admin_user_id: string; p_secret: string }
        Returns: Json
      }
      admin_block_client: {
        Args: {
          p_admin_user_id: string
          p_kind: string
          p_note: string
          p_secret: string
          p_value: string
        }
        Returns: undefined
      }
      admin_client_problems: {
        Args: { p_admin_user_id: string; p_days: number; p_secret: string }
        Returns: Json
      }
      admin_decide_suggestion: {
        Args: {
          p_admin_user_id: string
          p_decision: string
          p_english: string
          p_id: string
          p_note: string
          p_secret: string
          p_zomi: string
        }
        Returns: Json
      }
      admin_delete_announcement: {
        Args: { p_admin_user_id: string; p_id: string; p_secret: string }
        Returns: undefined
      }
      admin_delete_correction: {
        Args: { p_admin_user_id: string; p_id: number; p_secret: string }
        Returns: undefined
      }
      admin_dictionary_history: {
        Args: { p_admin_user_id: string; p_secret: string }
        Returns: Json
      }
      admin_dismiss_missing_word: {
        Args: {
          p_admin_user_id: string
          p_secret: string
          p_source_lang: string
          p_word: string
        }
        Returns: undefined
      }
      admin_document_overview: {
        Args: { p_admin_user_id: string; p_secret: string }
        Returns: Json
      }
      admin_gemini_usage: {
        Args: { p_admin_user_id: string; p_days?: number; p_secret: string }
        Returns: Json
      }
      admin_list_announcements: {
        Args: { p_admin_user_id: string; p_secret: string }
        Returns: Json
      }
      admin_log_dictionary_export: {
        Args: {
          p_admin_user_id: string
          p_count: number
          p_file_name: string
          p_format: string
          p_scope: string
          p_secret: string
        }
        Returns: undefined
      }
      admin_moderation: {
        Args: { p_admin_user_id: string; p_secret: string }
        Returns: Json
      }
      admin_overview: {
        Args: { p_admin_user_id: string; p_secret: string }
        Returns: Json
      }
      admin_publish_dictionary: {
        Args: {
          p_admin_user_id: string
          p_entries: Json
          p_file_name: string
          p_kind: string
          p_note: string
          p_secret: string
        }
        Returns: Json
      }
      admin_reply_feedback: {
        Args: {
          p_admin_user_id: string
          p_id: string
          p_reply: string
          p_secret: string
        }
        Returns: Json
      }
      admin_resolve_report: {
        Args: {
          p_admin_user_id: string
          p_id: string
          p_secret: string
          p_status: string
        }
        Returns: undefined
      }
      admin_save_announcement: {
        Args: {
          p_admin_user_id: string
          p_body: string
          p_ends_at: string
          p_id: string
          p_platform: string
          p_secret: string
          p_starts_at: string
          p_title: string
        }
        Returns: Json
      }
      admin_set_document_settings: {
        Args: {
          p_admin_user_id: string
          p_max_words: number
          p_secret: string
          p_weekly_limit: number
        }
        Returns: Json
      }
      admin_set_role: {
        Args: {
          p_admin_user_id: string
          p_note?: string
          p_role: string
          p_secret: string
          p_target_user_id: string
        }
        Returns: Json
      }
      admin_set_user_document_limit: {
        Args: {
          p_admin_user_id: string
          p_secret: string
          p_user_id: string
          p_weekly_limit: number
        }
        Returns: undefined
      }
      admin_set_verification: {
        Args: {
          p_admin_user_id: string
          p_approve: boolean
          p_secret: string
          p_target_user_id: string
        }
        Returns: undefined
      }
      admin_unblock_client: {
        Args: { p_admin_user_id: string; p_secret: string; p_value: string }
        Returns: undefined
      }
      admin_update_feedback: {
        Args: {
          p_admin_user_id: string
          p_id: string
          p_note: string
          p_secret: string
          p_status: string
        }
        Returns: undefined
      }
      admin_upsert_correction: {
        Args: {
          p_admin_user_id: string
          p_note: string
          p_secret: string
          p_source_key: string
          p_source_lang: string
          p_source_text: string
          p_target_lang: string
          p_translation: string
        }
        Returns: Json
      }
      admin_users: {
        Args: { p_admin_user_id: string; p_secret: string }
        Returns: Json
      }
      admin_verified_coverage: {
        Args: { p_admin_user_id: string; p_days: number; p_secret: string }
        Returns: Json
      }
      bump_user_stats: {
        Args: {
          p_contributions: number
          p_points: number
          p_secret: string
          p_translations: number
          p_user_id: string
        }
        Returns: undefined
      }
      count_user_translations: {
        Args: { p_secret: string; p_user_id: string }
        Returns: number
      }
      create_share: {
        Args: {
          p_confidence: number
          p_model: string
          p_secret: string
          p_source_language: string
          p_source_text: string
          p_target_language: string
          p_translated_text: string
        }
        Returns: string
      }
      create_user_document: {
        Args: {
          p_secret: string
          p_sections: Json
          p_source_lang: string
          p_target_lang: string
          p_title: string
          p_user_id: string
          p_word_count: number
        }
        Returns: Json
      }
      delete_user_data: {
        Args: { p_secret: string; p_user_id: string }
        Returns: undefined
      }
      delete_user_document: {
        Args: { p_id: string; p_secret: string; p_user_id: string }
        Returns: boolean
      }
      document_allowance: {
        Args: { p_secret: string; p_user_id: string }
        Returns: Json
      }
      document_allowance_for: { Args: { p_user_id: string }; Returns: Json }
      document_week_start: { Args: Record<PropertyKey, never>; Returns: string }
      ensure_portal_user:
        | {
            Args: {
              p_email: string
              p_name: string
              p_secret: string
              p_user_id: string
            }
            Returns: Json
          }
        | {
            Args: {
              p_email: string
              p_name: string
              p_secret: string
              p_super_verified: boolean
              p_user_id: string
            }
            Returns: Json
          }
      feedback_mark_emailed: {
        Args: { p_id: string; p_ok: boolean; p_secret: string }
        Returns: undefined
      }
      feedback_pending_emails: { Args: { p_secret: string }; Returns: Json }
      forget_push_device: {
        Args: { p_device_token: string; p_secret: string }
        Returns: undefined
      }
      get_anonymous_words: {
        Args: { p_anonymous_id: string; p_secret: string }
        Returns: number
      }
      get_user_collections: {
        Args: { p_secret: string; p_user_id: string }
        Returns: Json
      }
      get_user_document: {
        Args: { p_id: string; p_secret: string; p_user_id: string }
        Returns: Json
      }
      get_user_learning: {
        Args: { p_secret: string; p_user_id: string }
        Returns: Json
      }
      get_user_sync: {
        Args: { p_secret: string; p_user_id: string }
        Returns: Json
      }
      increment_anonymous_words: {
        Args: { p_anonymous_id: string; p_secret: string; p_words: number }
        Returns: number
      }
      list_announcements: {
        Args: { p_platform: string; p_secret: string }
        Returns: Json
      }
      list_blocked_clients: { Args: { p_secret: string }; Returns: Json }
      list_translation_corrections: {
        Args: { p_secret: string }
        Returns: Json
      }
      list_user_documents: {
        Args: { p_secret: string; p_user_id: string }
        Returns: Json
      }
      log_translation: {
        Args: {
          p_confidence: number
          p_email: string
          p_model: string
          p_name: string
          p_secret: string
          p_source_text: string
          p_target_language: string
          p_translated_text: string
          p_user_id: string
          p_word_count: number
        }
        Returns: undefined
      }
      mark_user_document_failed: {
        Args: { p_id: string; p_secret: string; p_user_id: string }
        Returns: undefined
      }
      my_submissions: {
        Args: { p_secret: string; p_user_id: string }
        Returns: Json
      }
      record_client_problems: {
        Args: { p_items: Json; p_secret: string }
        Returns: undefined
      }
      record_gemini_usage: {
        Args: {
          p_by_model: Json
          p_day: string
          p_errors: number
          p_output_tokens: number
          p_prompt_tokens: number
          p_requests: number
          p_secret: string
        }
        Returns: undefined
      }
      record_translation_signals: {
        Args: { p_missing: Json; p_secret: string; p_sources: Json }
        Returns: undefined
      }
      register_staff_push: {
        Args: {
          p_device_token: string
          p_enabled: boolean
          p_secret: string
          p_user_id: string
        }
        Returns: Json
      }
      rename_user_document: {
        Args: {
          p_id: string
          p_secret: string
          p_title: string
          p_user_id: string
        }
        Returns: boolean
      }
      request_verification: {
        Args: { p_reason: string; p_secret: string; p_user_id: string }
        Returns: Json
      }
      save_document_section: {
        Args: {
          p_id: string
          p_index: number
          p_kind: string
          p_secret: string
          p_translation: string
          p_user_id: string
          p_words_total: number
          p_words_verified: number
        }
        Returns: Json
      }
      save_user_collections: {
        Args: { p_data: Json; p_secret: string; p_user_id: string }
        Returns: string
      }
      save_user_learning: {
        Args: { p_progress: Json; p_secret: string; p_user_id: string }
        Returns: string
      }
      staff_push_targets: {
        Args: { p_kind: string; p_secret: string }
        Returns: Json
      }
      submit_feedback: {
        Args: {
          p_app_version: string
          p_contact_email: string
          p_content: string
          p_device_info: string
          p_secret: string
          p_title: string
          p_type: string
          p_user_id: string
        }
        Returns: Json
      }
      submit_translation_report: {
        Args: {
          p_reason: string
          p_reporter_id: string
          p_secret: string
          p_signed_in: boolean
          p_source_lang: string
          p_source_text: string
          p_target_lang: string
          p_translated_text: string
        }
        Returns: Json
      }
      submit_word_suggestion: {
        Args: {
          p_english: string
          p_example: string
          p_part_of_speech: string
          p_secret: string
          p_user_id: string
          p_zomi: string
        }
        Returns: Json
      }
      upsert_user_sync: {
        Args: {
          p_deleted?: Json
          p_glossary?: Json
          p_secret: string
          p_translations?: Json
          p_user_id: string
        }
        Returns: Json
      }
      user_id: { Args: Record<PropertyKey, never>; Returns: string }
      zomi_can: { Args: { p_cap: string; p_user_id: string }; Returns: boolean }
      zomi_is_admin: { Args: { p_user_id: string }; Returns: boolean }
      zomi_role: { Args: { p_user_id: string }; Returns: string }
      zomi_verify: { Args: { p_secret: string }; Returns: undefined }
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
