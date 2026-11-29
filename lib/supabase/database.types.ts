/**
 * Database types for supabase-js, matching supabase/migrations.
 *
 * Written by hand in the same format as the Supabase CLI output. Once your
 * project is linked, regenerate it instead of editing it:
 *   npx supabase gen types typescript --linked > lib/supabase/database.types.ts
 */

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "13";
  };
  public: {
    Tables: {
      modules: {
        Row: {
          id: string;
          name: string;
          description: string;
          criticity: number;
          last_update_date: string;
          position: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          description?: string;
          criticity: number;
          last_update_date?: string;
          position?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          description?: string;
          criticity?: number;
          last_update_date?: string;
          position?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      features: {
        Row: {
          id: string;
          module_id: string;
          name: string;
          description: string;
          criticity: number;
          last_update_date: string;
          position: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          module_id: string;
          name: string;
          description?: string;
          criticity: number;
          last_update_date?: string;
          position?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          module_id?: string;
          name?: string;
          description?: string;
          criticity?: number;
          last_update_date?: string;
          position?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "features_module_id_fkey";
            columns: ["module_id"];
            isOneToOne: false;
            referencedRelation: "modules";
            referencedColumns: ["id"];
          },
        ];
      };
      feedbacks: {
        Row: {
          id: string;
          source: Database["public"]["Enums"]["feedback_source"];
          external_id: string;
          author_name: string | null;
          author_email: string | null;
          subject: string | null;
          body: string;
          rating: number | null;
          received_at: string;
          raw: Json;
          created_at: string;
          source_url: string | null;
          triaged_at: string | null;
          is_bug: boolean;
          is_feature_request: boolean;
          module_id: string | null;
          feature_id: string | null;
          is_blocking: boolean | null;
          is_critical: boolean;
          bug_status: Database["public"]["Enums"]["bug_status"] | null;
          alerted_at: string | null;
          analyzed: boolean;
          bug_summary: string | null;
          alert_grouped_with: string | null;
          triage_rules_version: string | null;
        };
        Insert: {
          id?: string;
          source: Database["public"]["Enums"]["feedback_source"];
          external_id: string;
          author_name?: string | null;
          author_email?: string | null;
          subject?: string | null;
          body: string;
          rating?: number | null;
          received_at: string;
          raw?: Json;
          created_at?: string;
          source_url?: string | null;
          triaged_at?: string | null;
          is_bug?: boolean;
          is_feature_request?: boolean;
          module_id?: string | null;
          feature_id?: string | null;
          is_blocking?: boolean | null;
          is_critical?: boolean;
          bug_status?: Database["public"]["Enums"]["bug_status"] | null;
          alerted_at?: string | null;
          analyzed?: boolean;
          bug_summary?: string | null;
          alert_grouped_with?: string | null;
          triage_rules_version?: string | null;
        };
        Update: {
          id?: string;
          source?: Database["public"]["Enums"]["feedback_source"];
          external_id?: string;
          author_name?: string | null;
          author_email?: string | null;
          subject?: string | null;
          body?: string;
          rating?: number | null;
          received_at?: string;
          raw?: Json;
          created_at?: string;
          source_url?: string | null;
          triaged_at?: string | null;
          is_bug?: boolean;
          is_feature_request?: boolean;
          module_id?: string | null;
          feature_id?: string | null;
          is_blocking?: boolean | null;
          is_critical?: boolean;
          bug_status?: Database["public"]["Enums"]["bug_status"] | null;
          alerted_at?: string | null;
          analyzed?: boolean;
          bug_summary?: string | null;
          alert_grouped_with?: string | null;
          triage_rules_version?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "feedbacks_module_id_fkey";
            columns: ["module_id"];
            isOneToOne: false;
            referencedRelation: "modules";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "feedbacks_feature_id_fkey";
            columns: ["feature_id"];
            isOneToOne: false;
            referencedRelation: "features";
            referencedColumns: ["id"];
          },
        ];
      };
      email_sync_state: {
        Row: {
          mailbox: string;
          uid_validity: number;
          last_uid: number;
          last_synced_at: string;
        };
        Insert: {
          mailbox: string;
          uid_validity: number;
          last_uid?: number;
          last_synced_at?: string;
        };
        Update: {
          mailbox?: string;
          uid_validity?: number;
          last_uid?: number;
          last_synced_at?: string;
        };
        Relationships: [];
      };
      analysis_runs: {
        Row: {
          id: string;
          trigger: string;
          status: string;
          started_at: string;
          finished_at: string | null;
          model: string | null;
          feedbacks_processed: number;
          evolutions_created: number;
          evolutions_updated: number;
          input_tokens: number;
          output_tokens: number;
          error: string | null;
          rules_version: string | null;
        };
        Insert: {
          id?: string;
          trigger: string;
          status?: string;
          started_at?: string;
          finished_at?: string | null;
          model?: string | null;
          feedbacks_processed?: number;
          evolutions_created?: number;
          evolutions_updated?: number;
          input_tokens?: number;
          output_tokens?: number;
          error?: string | null;
          rules_version?: string | null;
        };
        Update: {
          id?: string;
          trigger?: string;
          status?: string;
          started_at?: string;
          finished_at?: string | null;
          model?: string | null;
          feedbacks_processed?: number;
          evolutions_created?: number;
          evolutions_updated?: number;
          input_tokens?: number;
          output_tokens?: number;
          error?: string | null;
          rules_version?: string | null;
        };
        Relationships: [];
      };
      evolutions: {
        Row: {
          id: string;
          title: string;
          problem: string;
          summary: string;
          kind: Database["public"]["Enums"]["evolution_kind"];
          module_id: string | null;
          feature_id: string | null;
          status: Database["public"]["Enums"]["evolution_status"];
          rice_reach: number | null;
          rice_impact: number;
          rice_confidence: number;
          rice_effort: number;
          rice_rationale: string;
          po_edited_fields: string[];
          created_at: string;
          updated_at: string;
          last_run_id: string | null;
          strategic_fit: "aligned" | "neutral" | "off" | null;
          strategic_fit_reason: string | null;
          strategy_version: string | null;
          rice_signals: Json | null;
          grouping_confidence: "high" | "medium" | "low" | null;
          grouping_differences: string | null;
          ai_rice_signals: Json | null;
          ai_effort_size: "XS" | "S" | "M" | "L" | "XL" | null;
          po_overrides: Json;
          po_to_review: string[];
        };
        Insert: {
          id?: string;
          title: string;
          problem?: string;
          summary?: string;
          kind: Database["public"]["Enums"]["evolution_kind"];
          module_id?: string | null;
          feature_id?: string | null;
          status?: Database["public"]["Enums"]["evolution_status"];
          rice_reach?: number | null;
          rice_impact?: number;
          rice_confidence?: number;
          rice_effort?: number;
          rice_rationale?: string;
          po_edited_fields?: string[];
          created_at?: string;
          updated_at?: string;
          last_run_id?: string | null;
          strategic_fit?: "aligned" | "neutral" | "off" | null;
          strategic_fit_reason?: string | null;
          strategy_version?: string | null;
          rice_signals?: Json | null;
          grouping_confidence?: "high" | "medium" | "low" | null;
          grouping_differences?: string | null;
          ai_rice_signals?: Json | null;
          ai_effort_size?: "XS" | "S" | "M" | "L" | "XL" | null;
          po_overrides?: Json;
          po_to_review?: string[];
        };
        Update: {
          id?: string;
          title?: string;
          problem?: string;
          summary?: string;
          kind?: Database["public"]["Enums"]["evolution_kind"];
          module_id?: string | null;
          feature_id?: string | null;
          status?: Database["public"]["Enums"]["evolution_status"];
          rice_reach?: number | null;
          rice_impact?: number;
          rice_confidence?: number;
          rice_effort?: number;
          rice_rationale?: string;
          po_edited_fields?: string[];
          created_at?: string;
          updated_at?: string;
          last_run_id?: string | null;
          strategic_fit?: "aligned" | "neutral" | "off" | null;
          strategic_fit_reason?: string | null;
          strategy_version?: string | null;
          rice_signals?: Json | null;
          grouping_confidence?: "high" | "medium" | "low" | null;
          grouping_differences?: string | null;
          ai_rice_signals?: Json | null;
          ai_effort_size?: "XS" | "S" | "M" | "L" | "XL" | null;
          po_overrides?: Json;
          po_to_review?: string[];
        };
        Relationships: [
          { foreignKeyName: "evolutions_module_id_fkey"; columns: ["module_id"]; isOneToOne: false; referencedRelation: "modules"; referencedColumns: ["id"] },
          { foreignKeyName: "evolutions_feature_id_fkey"; columns: ["feature_id"]; isOneToOne: false; referencedRelation: "features"; referencedColumns: ["id"] },
          { foreignKeyName: "evolutions_last_run_id_fkey"; columns: ["last_run_id"]; isOneToOne: false; referencedRelation: "analysis_runs"; referencedColumns: ["id"] },
        ];
      };
      evolution_feedbacks: {
        Row: {
          evolution_id: string;
          feedback_id: string;
          quote: string;
          clarity: "explicit" | "partial" | "solution_only" | null;
          signals: Json | null;
          run_id: string | null;
          created_at: string;
        };
        Insert: {
          evolution_id: string;
          feedback_id: string;
          quote?: string;
          clarity?: "explicit" | "partial" | "solution_only" | null;
          signals?: Json | null;
          run_id?: string | null;
          created_at?: string;
        };
        Update: {
          evolution_id?: string;
          feedback_id?: string;
          quote?: string;
          clarity?: "explicit" | "partial" | "solution_only" | null;
          signals?: Json | null;
          run_id?: string | null;
          created_at?: string;
        };
        Relationships: [
          { foreignKeyName: "evolution_feedbacks_evolution_id_fkey"; columns: ["evolution_id"]; isOneToOne: false; referencedRelation: "evolutions"; referencedColumns: ["id"] },
          { foreignKeyName: "evolution_feedbacks_feedback_id_fkey"; columns: ["feedback_id"]; isOneToOne: false; referencedRelation: "feedbacks"; referencedColumns: ["id"] },
          { foreignKeyName: "evolution_feedbacks_run_id_fkey"; columns: ["run_id"]; isOneToOne: false; referencedRelation: "analysis_runs"; referencedColumns: ["id"] },
        ];
      };
      agent_settings: {
        Row: {
          scope: string;
          critical_threshold: number | null;
          always_critical_module_ids: string[];
          blocking_keywords: string[];
          formula: Json | null;
          story_format: Json | null;
          updated_at: string;
        };
        Insert: {
          scope: string;
          formula?: Json | null;
          story_format?: Json | null;
          critical_threshold?: number | null;
          always_critical_module_ids?: string[];
          blocking_keywords?: string[];
          updated_at?: string;
        };
        Update: {
          scope?: string;
          formula?: Json | null;
          story_format?: Json | null;
          critical_threshold?: number | null;
          always_critical_module_ids?: string[];
          blocking_keywords?: string[];
          updated_at?: string;
        };
        Relationships: [];
      };
      agent_rules: {
        Row: {
          id: string;
          scope: string;
          text: string;
          author: string;
          enabled: boolean;
          position: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          scope: string;
          text: string;
          author?: string;
          enabled?: boolean;
          position?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          scope?: string;
          text?: string;
          author?: string;
          enabled?: boolean;
          position?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      agent_rule_snapshots: {
        Row: {
          version: string;
          scope: string;
          content: Json;
          created_at: string;
        };
        Insert: {
          version: string;
          scope: string;
          content: Json;
          created_at?: string;
        };
        Update: {
          version?: string;
          scope?: string;
          content?: Json;
          created_at?: string;
        };
        Relationships: [];
      };
      product_strategy: {
        Row: {
          id: boolean;
          strategy: string;
          period_start: string | null;
          premium_domains: string[];
          updated_at: string;
        };
        Insert: {
          id?: boolean;
          strategy?: string;
          period_start?: string | null;
          premium_domains?: string[];
          updated_at?: string;
        };
        Update: {
          id?: boolean;
          strategy?: string;
          period_start?: string | null;
          premium_domains?: string[];
          updated_at?: string;
        };
        Relationships: [];
      };
      story_briefs: {
        Row: {
          evolution_id: string;
          status: "pending" | "running" | "ready" | "failed";
          personas: Json;
          business_need: string;
          pain: string;
          value: string;
          strategy_link: string;
          proposed_solutions: string[];
          to_dig: boolean;
          questions: string[];
          po_edited: boolean;
          model: string | null;
          error: string | null;
          input_tokens: number;
          output_tokens: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          evolution_id: string;
          status?: "pending" | "running" | "ready" | "failed";
          personas?: Json;
          business_need?: string;
          pain?: string;
          value?: string;
          strategy_link?: string;
          proposed_solutions?: string[];
          to_dig?: boolean;
          questions?: string[];
          po_edited?: boolean;
          model?: string | null;
          error?: string | null;
          input_tokens?: number;
          output_tokens?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          evolution_id?: string;
          status?: "pending" | "running" | "ready" | "failed";
          personas?: Json;
          business_need?: string;
          pain?: string;
          value?: string;
          strategy_link?: string;
          proposed_solutions?: string[];
          to_dig?: boolean;
          questions?: string[];
          po_edited?: boolean;
          model?: string | null;
          error?: string | null;
          input_tokens?: number;
          output_tokens?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      user_stories: {
        Row: {
          id: string;
          evolution_id: string;
          persona_id: string | null;
          persona_name: string;
          body: string;
          status: "draft" | "validated" | "synced";
          po_edited: boolean;
          need: string;
          benefit: string;
          development: string;
          acceptance_criteria: Json;
          complexity: string | null;
          out_of_scope: string[];
          open_questions: string[];
          hypothesis: boolean;
          position: number;
          model: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          evolution_id: string;
          persona_id?: string | null;
          persona_name: string;
          body?: string;
          status?: "draft" | "validated" | "synced";
          po_edited?: boolean;
          need: string;
          benefit: string;
          development: string;
          acceptance_criteria?: Json;
          complexity?: string | null;
          out_of_scope?: string[];
          open_questions?: string[];
          hypothesis?: boolean;
          position?: number;
          model?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          evolution_id?: string;
          persona_id?: string | null;
          persona_name?: string;
          body?: string;
          status?: "draft" | "validated" | "synced";
          po_edited?: boolean;
          need?: string;
          benefit?: string;
          development?: string;
          acceptance_criteria?: Json;
          complexity?: string | null;
          out_of_scope?: string[];
          open_questions?: string[];
          hypothesis?: boolean;
          position?: number;
          model?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      eval_runs: {
        Row: {
          id: string;
          kind: "rice";
          status: "running" | "succeeded" | "failed";
          model: string | null;
          runs: number;
          result: Json | null;
          error: string | null;
          created_at: string;
          finished_at: string | null;
        };
        Insert: {
          id?: string;
          kind?: "rice";
          status?: "running" | "succeeded" | "failed";
          model?: string | null;
          runs?: number;
          result?: Json | null;
          error?: string | null;
          created_at?: string;
          finished_at?: string | null;
        };
        Update: {
          id?: string;
          kind?: "rice";
          status?: "running" | "succeeded" | "failed";
          model?: string | null;
          runs?: number;
          result?: Json | null;
          error?: string | null;
          created_at?: string;
          finished_at?: string | null;
        };
        Relationships: [];
      };
      grouping_corrections: {
        Row: {
          id: string;
          action: "split" | "merge";
          before: Json;
          after: Json;
          recomputed: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          action: "split" | "merge";
          before: Json;
          after: Json;
          recomputed?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          action?: "split" | "merge";
          before?: Json;
          after?: Json;
          recomputed?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      rice_corrections: {
        Row: {
          id: string;
          evolution_id: string;
          field: "blocking" | "frequency" | "breadth" | "clarity" | "agreement" | "impact" | "confidence" | "effort" | "reach" | "alignment";
          action: "edit" | "revert" | "keep" | "accept_ai" | "auto_cleared";
          ai_value: string | null;
          previous_value: string | null;
          new_value: string | null;
          ai_signals: Json | null;
          ai_effort_size: string | null;
          ai_rationale: string | null;
          strategy: string | null;
          feedback_ids: string[];
          run_id: string | null;
          model: string | null;
          rules_version: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          evolution_id: string;
          field: "blocking" | "frequency" | "breadth" | "clarity" | "agreement" | "impact" | "confidence" | "effort" | "reach" | "alignment";
          action: "edit" | "revert" | "keep" | "accept_ai" | "auto_cleared";
          ai_value?: string | null;
          previous_value?: string | null;
          new_value?: string | null;
          ai_signals?: Json | null;
          ai_effort_size?: string | null;
          ai_rationale?: string | null;
          strategy?: string | null;
          feedback_ids?: string[];
          run_id?: string | null;
          model?: string | null;
          rules_version?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          evolution_id?: string;
          field?: "blocking" | "frequency" | "breadth" | "clarity" | "agreement" | "impact" | "confidence" | "effort" | "reach" | "alignment";
          action?: "edit" | "revert" | "keep" | "accept_ai" | "auto_cleared";
          ai_value?: string | null;
          previous_value?: string | null;
          new_value?: string | null;
          ai_signals?: Json | null;
          ai_effort_size?: string | null;
          ai_rationale?: string | null;
          strategy?: string | null;
          feedback_ids?: string[];
          run_id?: string | null;
          model?: string | null;
          rules_version?: string | null;
          created_at?: string;
        };
        Relationships: [
          { foreignKeyName: "rice_corrections_evolution_id_fkey"; columns: ["evolution_id"]; isOneToOne: false; referencedRelation: "evolutions"; referencedColumns: ["id"] },
          { foreignKeyName: "rice_corrections_run_id_fkey"; columns: ["run_id"]; isOneToOne: false; referencedRelation: "analysis_runs"; referencedColumns: ["id"] },
        ];
      };
      analysis_evals: {
        Row: {
          id: string;
          status: "running" | "succeeded" | "failed";
          error: string | null;
          version_key: string;
          version_number: number;
          fingerprint: Json;
          mode: "llm" | "rules" | "replay";
          replay_of: string | null;
          runs: number;
          result: Json | null;
          answers: Json | null;
          input_tokens: number;
          output_tokens: number;
          duration_ms: number | null;
          created_at: string;
          finished_at: string | null;
        };
        Insert: {
          id?: string;
          status?: "running" | "succeeded" | "failed";
          error?: string | null;
          version_key: string;
          version_number: number;
          fingerprint: Json;
          mode: "llm" | "rules" | "replay";
          replay_of?: string | null;
          runs: number;
          result?: Json | null;
          answers?: Json | null;
          input_tokens?: number;
          output_tokens?: number;
          duration_ms?: number | null;
          created_at?: string;
          finished_at?: string | null;
        };
        Update: {
          id?: string;
          status?: "running" | "succeeded" | "failed";
          error?: string | null;
          version_key?: string;
          version_number?: number;
          fingerprint?: Json;
          mode?: "llm" | "rules" | "replay";
          replay_of?: string | null;
          runs?: number;
          result?: Json | null;
          answers?: Json | null;
          input_tokens?: number;
          output_tokens?: number;
          duration_ms?: number | null;
          created_at?: string;
          finished_at?: string | null;
        };
        Relationships: [
          { foreignKeyName: "analysis_evals_replay_of_fkey"; columns: ["replay_of"]; isOneToOne: false; referencedRelation: "analysis_evals"; referencedColumns: ["id"] },
        ];
      };
      llm_calls: {
        Row: {
          id: string;
          usage: "triage" | "analysis" | "grouping" | "rice" | "alignment" | "user_stories" | "user_stories_review" | "configuration" | "eval_triage" | "eval_analysis" | "eval_rice";
          model: string;
          started_at: string;
          finished_at: string;
          duration_ms: number;
          input_tokens: number;
          cached_input_tokens: number;
          output_tokens: number;
          success: boolean;
          error: string | null;
          metadata: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          usage: "triage" | "analysis" | "grouping" | "rice" | "alignment" | "user_stories" | "user_stories_review" | "configuration" | "eval_triage" | "eval_analysis" | "eval_rice";
          model: string;
          started_at: string;
          finished_at: string;
          duration_ms: number;
          input_tokens?: number;
          cached_input_tokens?: number;
          output_tokens?: number;
          success: boolean;
          error?: string | null;
          metadata?: Json;
          created_at?: string;
        };
        Update: {
          id?: string;
          usage?: "triage" | "analysis" | "grouping" | "rice" | "alignment" | "user_stories" | "user_stories_review" | "configuration" | "eval_triage" | "eval_analysis" | "eval_rice";
          model?: string;
          started_at?: string;
          finished_at?: string;
          duration_ms?: number;
          input_tokens?: number;
          cached_input_tokens?: number;
          output_tokens?: number;
          success?: boolean;
          error?: string | null;
          metadata?: Json;
          created_at?: string;
        };
        Relationships: [];
      };
      golden_evolutions: {
        Row: {
          key: string;
          label: string;
          kind: "new_feature" | "improvement" | "already_exists";
          feature: string | null;
          blocking: "blocking" | "workaround" | "comfort" | "unknown";
          frequency: "daily" | "weekly" | "monthly" | "occasional" | "unknown";
          breadth: "team" | "individual" | "unknown";
          clarity: "explicit" | "partial" | "solution_only";
          effort_size: "XS" | "S" | "M" | "L" | "XL";
          workaround_cost: "none" | "minutes" | "hours_weekly" | "external_or_errors";
          business_stakes: "none" | "long_wait" | "churn_risk" | "deal_blocked";
          expected_impact: number | null;
          expected_confidence: number | null;
          position: number;
          updated_at: string;
        };
        Insert: {
          key: string;
          label: string;
          kind: "new_feature" | "improvement" | "already_exists";
          feature?: string | null;
          blocking: "blocking" | "workaround" | "comfort" | "unknown";
          frequency: "daily" | "weekly" | "monthly" | "occasional" | "unknown";
          breadth: "team" | "individual" | "unknown";
          clarity: "explicit" | "partial" | "solution_only";
          effort_size: "XS" | "S" | "M" | "L" | "XL";
          workaround_cost?: "none" | "minutes" | "hours_weekly" | "external_or_errors";
          business_stakes?: "none" | "long_wait" | "churn_risk" | "deal_blocked";
          expected_impact?: number | null;
          expected_confidence?: number | null;
          position?: number;
          updated_at?: string;
        };
        Update: {
          key?: string;
          label?: string;
          kind?: "new_feature" | "improvement" | "already_exists";
          feature?: string | null;
          blocking?: "blocking" | "workaround" | "comfort" | "unknown";
          frequency?: "daily" | "weekly" | "monthly" | "occasional" | "unknown";
          breadth?: "team" | "individual" | "unknown";
          clarity?: "explicit" | "partial" | "solution_only";
          effort_size?: "XS" | "S" | "M" | "L" | "XL";
          workaround_cost?: "none" | "minutes" | "hours_weekly" | "external_or_errors";
          business_stakes?: "none" | "long_wait" | "churn_risk" | "deal_blocked";
          expected_impact?: number | null;
          expected_confidence?: number | null;
          position?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      golden_feedbacks: {
        Row: {
          id: string;
          source: "trustpilot" | "gorgias" | "email";
          author_name: string;
          author_email: string | null;
          subject: string | null;
          body: string;
          rating: number | null;
          expected_bug: Json | null;
          expected_requests: string[];
          position: number;
          updated_at: string;
        };
        Insert: {
          id: string;
          source: "trustpilot" | "gorgias" | "email";
          author_name?: string;
          author_email?: string | null;
          subject?: string | null;
          body: string;
          rating?: number | null;
          expected_bug?: Json | null;
          expected_requests?: string[];
          position?: number;
          updated_at?: string;
        };
        Update: {
          id?: string;
          source?: "trustpilot" | "gorgias" | "email";
          author_name?: string;
          author_email?: string | null;
          subject?: string | null;
          body?: string;
          rating?: number | null;
          expected_bug?: Json | null;
          expected_requests?: string[];
          position?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      personas: {
        Row: {
          id: string;
          name: string;
          description: string;
          position: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          description?: string;
          position?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          description?: string;
          position?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      save_configuration: {
        Args: { payload: Json };
        Returns: undefined;
      };
    };
    Enums: {
      feedback_source: "email" | "trustpilot" | "gorgias";
      bug_status: "new" | "acknowledged" | "resolved";
      evolution_kind: "new_feature" | "improvement" | "already_exists";
      evolution_status: "to_review" | "accepted" | "rejected" | "shipped";
    };
    CompositeTypes: { [_ in never]: never };
  };
};
