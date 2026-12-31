
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "account_notices": {
                  Row: {
                    "created_at": string,"id": number,"message": string,"seen_at": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: never,"message": string,"seen_at"?: string | null,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: never,"message"?: string,"seen_at"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "account_notices_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"account_standings": {
                  Row: {
                    "limited_until": string | null,"suspended_until": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "limited_until"?: string | null,"suspended_until"?: string | null,"user_id": string
                  }
                  Update: {
                    "limited_until"?: string | null,"suspended_until"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "account_standings_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"billing_customers": {
                  Row: {
                    "created_at": string,"stripe_customer_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"stripe_customer_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"stripe_customer_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "billing_customers_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"billing_subscriptions": {
                  Row: {
                    "cancel_at_period_end": boolean,"current_period_end": string | null,"event_at": string,"price_id": string | null,"status": string,"stripe_subscription_id": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cancel_at_period_end"?: boolean,"current_period_end"?: string | null,"event_at": string,"price_id"?: string | null,"status": string,"stripe_subscription_id": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "cancel_at_period_end"?: boolean,"current_period_end"?: string | null,"event_at"?: string,"price_id"?: string | null,"status"?: string,"stripe_subscription_id"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "billing_subscriptions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"blocks": {
                  Row: {
                    "blocked_id": string,"blocker_id": string,"created_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "blocked_id": string,"blocker_id": string,"created_at"?: string
                  }
                  Update: {
                    "blocked_id"?: string,"blocker_id"?: string,"created_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "blocks_blocked_id_fkey"
      columns: ["blocked_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "blocks_blocker_id_fkey"
      columns: ["blocker_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"case_triage": {
                  Row: {
                    "case_key": string,"note": string,"severity": number,"text_hash": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "case_key": string,"note": string,"severity": number,"text_hash": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "case_key"?: string,"note"?: string,"severity"?: number,"text_hash"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "case_triage_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"catalog_lists": {
                  Row: {
                    "list_key": string,"position": number,"title_id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "list_key": string,"position": number,"title_id": number
                  }
                  Update: {
                    "list_key"?: string,"position"?: number,"title_id"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "catalog_lists_title_id_fkey"
      columns: ["title_id"]
isOneToOne: false
      referencedRelation: "titles"
      referencedColumns: ["id"]
    }
                  ]
                },"check_settings": {
                  Row: {
                    "claude_daily_limit": number,"claude_enabled": boolean,"claude_monthly_limit": number,"claude_person_spoiler": number,"claude_person_triage": number,"claude_person_unclear": number,"enabled": boolean,"id": boolean,"last_free_ok_at": string | null,"outage_minutes": number,"ratings_end_percent": number,"ratings_high": number,"ratings_history_days": number,"ratings_low": number,"ratings_min": number,"ratings_new_percent": number,"ratings_times": number,"ratings_window_hours": number
                  }
                  ComputedFields: never
                  Insert: {
                    "claude_daily_limit"?: number,"claude_enabled"?: boolean,"claude_monthly_limit"?: number,"claude_person_spoiler"?: number,"claude_person_triage"?: number,"claude_person_unclear"?: number,"enabled"?: boolean,"id"?: boolean,"last_free_ok_at"?: string | null,"outage_minutes"?: number,"ratings_end_percent"?: number,"ratings_high"?: number,"ratings_history_days"?: number,"ratings_low"?: number,"ratings_min"?: number,"ratings_new_percent"?: number,"ratings_times"?: number,"ratings_window_hours"?: number
                  }
                  Update: {
                    "claude_daily_limit"?: number,"claude_enabled"?: boolean,"claude_monthly_limit"?: number,"claude_person_spoiler"?: number,"claude_person_triage"?: number,"claude_person_unclear"?: number,"enabled"?: boolean,"id"?: boolean,"last_free_ok_at"?: string | null,"outage_minutes"?: number,"ratings_end_percent"?: number,"ratings_high"?: number,"ratings_history_days"?: number,"ratings_low"?: number,"ratings_min"?: number,"ratings_new_percent"?: number,"ratings_times"?: number,"ratings_window_hours"?: number
                  }
                  Relationships: [
                    
                  ]
                },"claude_asked": {
                  Row: {
                    "answer": Json | null,"asked_at": string,"purpose": string,"target_key": string,"text_hash": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "answer"?: Json | null,"asked_at"?: string,"purpose": string,"target_key": string,"text_hash": string,"user_id": string
                  }
                  Update: {
                    "answer"?: Json | null,"asked_at"?: string,"purpose"?: string,"target_key"?: string,"text_hash"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "claude_asked_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"claude_usage": {
                  Row: {
                    "calls": number,"day": string
                  }
                  ComputedFields: never
                  Insert: {
                    "calls"?: number,"day": string
                  }
                  Update: {
                    "calls"?: number,"day"?: string
                  }
                  Relationships: [
                    
                  ]
                },"comments": {
                  Row: {
                    "author_id": string,"body": string,"created_at": string,"held_at": string | null,"hidden_at": string | null,"id": number,"list_id": number | null,"log_id": number | null,"notified_at": string | null,"removed_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id": string,"body": string,"created_at"?: string,"held_at"?: string | null,"hidden_at"?: string | null,"id"?: never,"list_id"?: number | null,"log_id"?: number | null,"notified_at"?: string | null,"removed_at"?: string | null
                  }
                  Update: {
                    "author_id"?: string,"body"?: string,"created_at"?: string,"held_at"?: string | null,"hidden_at"?: string | null,"id"?: never,"list_id"?: number | null,"log_id"?: number | null,"notified_at"?: string | null,"removed_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "comments_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "comments_list_id_fkey"
      columns: ["list_id"]
isOneToOne: false
      referencedRelation: "lists"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "comments_log_id_fkey"
      columns: ["log_id"]
isOneToOne: false
      referencedRelation: "dated_ratings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "comments_log_id_fkey"
      columns: ["log_id"]
isOneToOne: false
      referencedRelation: "logs"
      referencedColumns: ["id"]
    }
                  ]
                },"content_checks": {
                  Row: {
                    "attempts": number,"busy_retries": number,"comment_id": number | null,"created_at": string,"episode_id": number | null,"held_body": string | null,"id": number,"idea_id": number | null,"kind": string,"lease_until": string | null,"list_id": number | null,"log_id": number | null,"needs_support": boolean,"priority": number,"reason": string | null,"shown_early": boolean,"status": string,"target_key": string,"title_id": number | null,"updated_at": string,"user_id": string,"version": number,"check_approve": undefined | null,"check_auto_removal": number | null,"check_body": string | null,"check_context": Json | null,"check_has_strike": boolean | null,"check_hidden": boolean | null,"check_hide": undefined | null,"check_show": undefined | null,"check_tries_used": boolean | null,"spoiler_worth_asking": boolean | null
                  }
                  ComputedFields: "check_approve" | "check_auto_removal" | "check_body" | "check_context" | "check_has_strike" | "check_hidden" | "check_hide" | "check_show" | "check_tries_used" | "spoiler_worth_asking"
                  Insert: {
                    "attempts"?: number,"busy_retries"?: number,"comment_id"?: number | null,"created_at"?: string,"episode_id"?: number | null,"held_body"?: string | null,"id"?: never,"idea_id"?: number | null,"kind": string,"lease_until"?: string | null,"list_id"?: number | null,"log_id"?: number | null,"needs_support"?: never,"priority"?: number,"reason"?: string | null,"shown_early"?: boolean,"status"?: string,"target_key"?: never,"title_id"?: number | null,"updated_at"?: string,"user_id": string,"version"?: number
                  }
                  Update: {
                    "attempts"?: number,"busy_retries"?: number,"comment_id"?: number | null,"created_at"?: string,"episode_id"?: number | null,"held_body"?: string | null,"id"?: never,"idea_id"?: number | null,"kind"?: string,"lease_until"?: string | null,"list_id"?: number | null,"log_id"?: number | null,"needs_support"?: never,"priority"?: number,"reason"?: string | null,"shown_early"?: boolean,"status"?: string,"target_key"?: never,"title_id"?: number | null,"updated_at"?: string,"user_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "content_checks_comment_id_fkey"
      columns: ["comment_id"]
isOneToOne: false
      referencedRelation: "comments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "content_checks_idea_id_fkey"
      columns: ["idea_id"]
isOneToOne: false
      referencedRelation: "ideas"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "content_checks_list_id_fkey"
      columns: ["list_id"]
isOneToOne: false
      referencedRelation: "lists"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "content_checks_list_note_fkey"
      columns: ["list_id","title_id"]
isOneToOne: false
      referencedRelation: "list_entries"
      referencedColumns: ["list_id","title_id"]
    },{
      foreignKeyName: "content_checks_log_id_fkey"
      columns: ["log_id"]
isOneToOne: false
      referencedRelation: "dated_ratings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "content_checks_log_id_fkey"
      columns: ["log_id"]
isOneToOne: false
      referencedRelation: "logs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "content_checks_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"credits": {
                  Row: {
                    "department": string | null,"kind": string,"person_id": number,"role": string,"sort_order": number | null,"source": string,"title_id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "department"?: string | null,"kind": string,"person_id": number,"role"?: string,"sort_order"?: number | null,"source"?: string,"title_id": number
                  }
                  Update: {
                    "department"?: string | null,"kind"?: string,"person_id"?: number,"role"?: string,"sort_order"?: number | null,"source"?: string,"title_id"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "credits_person_id_fkey"
      columns: ["person_id"]
isOneToOne: false
      referencedRelation: "people"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "credits_title_id_fkey"
      columns: ["title_id"]
isOneToOne: false
      referencedRelation: "titles"
      referencedColumns: ["id"]
    }
                  ]
                },"episode_watches": {
                  Row: {
                    "episode_id": number,"user_id": string,"watched_on": string
                  }
                  ComputedFields: never
                  Insert: {
                    "episode_id": number,"user_id": string,"watched_on"?: string
                  }
                  Update: {
                    "episode_id"?: number,"user_id"?: string,"watched_on"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "episode_watches_episode_id_fkey"
      columns: ["episode_id"]
isOneToOne: false
      referencedRelation: "episodes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "episode_watches_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"episodes": {
                  Row: {
                    "air_date": string | null,"episode_number": number,"id": number,"name": string | null,"overview": string | null,"removed_at": string | null,"runtime_minutes": number | null,"season_id": number,"season_number": number,"still_path": string | null,"title_id": number,"tmdb_id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "air_date"?: string | null,"episode_number": number,"id"?: never,"name"?: string | null,"overview"?: string | null,"removed_at"?: string | null,"runtime_minutes"?: number | null,"season_id": number,"season_number": number,"still_path"?: string | null,"title_id": number,"tmdb_id": number
                  }
                  Update: {
                    "air_date"?: string | null,"episode_number"?: number,"id"?: never,"name"?: string | null,"overview"?: string | null,"removed_at"?: string | null,"runtime_minutes"?: number | null,"season_id"?: number,"season_number"?: number,"still_path"?: string | null,"title_id"?: number,"tmdb_id"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "episodes_season_id_fkey"
      columns: ["season_id"]
isOneToOne: false
      referencedRelation: "seasons"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "episodes_title_id_fkey"
      columns: ["title_id"]
isOneToOne: false
      referencedRelation: "titles"
      referencedColumns: ["id"]
    }
                  ]
                },"favorites": {
                  Row: {
                    "media_type": string,"position": number,"title_id": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "media_type": string,"position": number,"title_id": number,"user_id": string
                  }
                  Update: {
                    "media_type"?: string,"position"?: number,"title_id"?: number,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "favorites_title_id_fkey"
      columns: ["title_id"]
isOneToOne: false
      referencedRelation: "titles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "favorites_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"feeling_keywords": {
                  Row: {
                    "feeling": string,"keyword": string
                  }
                  ComputedFields: never
                  Insert: {
                    "feeling": string,"keyword": string
                  }
                  Update: {
                    "feeling"?: string,"keyword"?: string
                  }
                  Relationships: [
                    
                  ]
                },"follows": {
                  Row: {
                    "accepted_at": string | null,"created_at": string,"followee_id": string,"follower_id": string,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string | null,"created_at"?: string,"followee_id": string,"follower_id": string,"status": string
                  }
                  Update: {
                    "accepted_at"?: string | null,"created_at"?: string,"followee_id"?: string,"follower_id"?: string,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "follows_followee_id_fkey"
      columns: ["followee_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "follows_follower_id_fkey"
      columns: ["follower_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"idea_votes": {
                  Row: {
                    "created_at": string,"idea_id": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"idea_id": number,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"idea_id"?: number,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "idea_votes_idea_id_fkey"
      columns: ["idea_id"]
isOneToOne: false
      referencedRelation: "ideas"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "idea_votes_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"ideas": {
                  Row: {
                    "author_id": string | null,"body": string | null,"created_at": string,"held_at": string | null,"id": number,"is_team": boolean,"merged_into": number | null,"removed_at": string | null,"status": string,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id"?: string | null,"body"?: string | null,"created_at"?: string,"held_at"?: string | null,"id"?: never,"is_team"?: boolean,"merged_into"?: number | null,"removed_at"?: string | null,"status"?: string,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "author_id"?: string | null,"body"?: string | null,"created_at"?: string,"held_at"?: string | null,"id"?: never,"is_team"?: boolean,"merged_into"?: number | null,"removed_at"?: string | null,"status"?: string,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ideas_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ideas_merged_into_fkey"
      columns: ["merged_into"]
isOneToOne: false
      referencedRelation: "ideas"
      referencedColumns: ["id"]
    }
                  ]
                },"import_items": {
                  Row: {
                    "attempts": number,"id": number,"job_id": number,"payload": NonNullable<Json>,"ref": string,"skip_reason": string | null,"status": string,"title_id": number | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"id"?: never,"job_id": number,"payload": NonNullable<Json>,"ref": string,"skip_reason"?: string | null,"status"?: string,"title_id"?: number | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "attempts"?: number,"id"?: never,"job_id"?: number,"payload"?: NonNullable<Json>,"ref"?: string,"skip_reason"?: string | null,"status"?: string,"title_id"?: number | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "import_items_job_id_fkey"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "import_jobs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "import_items_title_id_fkey"
      columns: ["title_id"]
isOneToOne: false
      referencedRelation: "titles"
      referencedColumns: ["id"]
    }
                  ]
                },"import_jobs": {
                  Row: {
                    "applied": number,"created_at": string,"favorites_allowed": boolean | null,"finished_at": string | null,"id": number,"list_ids": NonNullable<Json>,"lists": NonNullable<Json>,"locked_until": string | null,"run_attempts": number,"skipped": number,"source": string,"status": string,"total": number | null,"unmatched": number,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "applied"?: number,"created_at"?: string,"favorites_allowed"?: boolean | null,"finished_at"?: string | null,"id"?: never,"list_ids"?: NonNullable<Json>,"lists"?: NonNullable<Json>,"locked_until"?: string | null,"run_attempts"?: number,"skipped"?: number,"source": string,"status"?: string,"total"?: number | null,"unmatched"?: number,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "applied"?: number,"created_at"?: string,"favorites_allowed"?: boolean | null,"finished_at"?: string | null,"id"?: never,"list_ids"?: NonNullable<Json>,"lists"?: NonNullable<Json>,"locked_until"?: string | null,"run_attempts"?: number,"skipped"?: number,"source"?: string,"status"?: string,"total"?: number | null,"unmatched"?: number,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "import_jobs_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"import_title_matches": {
                  Row: {
                    "created_at": string,"key": string,"title_id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"key": string,"title_id": number
                  }
                  Update: {
                    "created_at"?: string,"key"?: string,"title_id"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "import_title_matches_title_id_fkey"
      columns: ["title_id"]
isOneToOne: false
      referencedRelation: "titles"
      referencedColumns: ["id"]
    }
                  ]
                },"join_agreements": {
                  Row: {
                    "agreed_at": string,"privacy_version": number,"terms_version": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "agreed_at"?: string,"privacy_version": number,"terms_version": number,"user_id": string
                  }
                  Update: {
                    "agreed_at"?: string,"privacy_version"?: number,"terms_version"?: number,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "join_agreements_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"join_settings": {
                  Row: {
                    "id": boolean,"min_privacy_version": number,"min_terms_version": number,"required": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: boolean,"min_privacy_version"?: number,"min_terms_version"?: number,"required"?: boolean
                  }
                  Update: {
                    "id"?: boolean,"min_privacy_version"?: number,"min_terms_version"?: number,"required"?: boolean
                  }
                  Relationships: [
                    
                  ]
                },"legal_pages": {
                  Row: {
                    "body": string,"published_at": string,"slug": string,"title": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"published_at"?: string,"slug": string,"title": string,"version": number
                  }
                  Update: {
                    "body"?: string,"published_at"?: string,"slug"?: string,"title"?: string,"version"?: number
                  }
                  Relationships: [
                    
                  ]
                },"list_collaborators": {
                  Row: {
                    "invited_at": string,"list_id": number,"notified_at": string | null,"status": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "invited_at"?: string,"list_id": number,"notified_at"?: string | null,"status": string,"user_id": string
                  }
                  Update: {
                    "invited_at"?: string,"list_id"?: number,"notified_at"?: string | null,"status"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "list_collaborators_list_id_fkey"
      columns: ["list_id"]
isOneToOne: false
      referencedRelation: "lists"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "list_collaborators_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"list_entries": {
                  Row: {
                    "added_at": string,"added_by": string | null,"list_id": number,"note": string | null,"position": number,"title_id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "added_at"?: string,"added_by"?: string | null,"list_id": number,"note"?: string | null,"position": number,"title_id": number
                  }
                  Update: {
                    "added_at"?: string,"added_by"?: string | null,"list_id"?: number,"note"?: string | null,"position"?: number,"title_id"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "list_entries_added_by_fkey"
      columns: ["added_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "list_entries_list_id_fkey"
      columns: ["list_id"]
isOneToOne: false
      referencedRelation: "lists"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "list_entries_title_id_fkey"
      columns: ["title_id"]
isOneToOne: false
      referencedRelation: "titles"
      referencedColumns: ["id"]
    }
                  ]
                },"list_likes": {
                  Row: {
                    "created_at": string,"list_id": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"list_id": number,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"list_id"?: number,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "list_likes_list_id_fkey"
      columns: ["list_id"]
isOneToOne: false
      referencedRelation: "lists"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "list_likes_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"lists": {
                  Row: {
                    "created_at": string,"description": string | null,"held_at": string | null,"id": number,"is_collaborative": boolean,"is_ranked": boolean,"name": string,"owner_id": string,"removed_at": string | null,"search_text": string | null,"source": string,"updated_at": string,"entry_count": number | null
                  }
                  ComputedFields: "entry_count"
                  Insert: {
                    "created_at"?: string,"description"?: string | null,"held_at"?: string | null,"id"?: never,"is_collaborative"?: boolean,"is_ranked"?: boolean,"name": string,"owner_id": string,"removed_at"?: string | null,"search_text"?: never,"source"?: string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"description"?: string | null,"held_at"?: string | null,"id"?: never,"is_collaborative"?: boolean,"is_ranked"?: boolean,"name"?: string,"owner_id"?: string,"removed_at"?: string | null,"search_text"?: never,"source"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "lists_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"log_import_refs": {
                  Row: {
                    "log_id": number,"ref": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "log_id": number,"ref": string,"user_id": string
                  }
                  Update: {
                    "log_id"?: number,"ref"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "log_import_refs_log_id_fkey"
      columns: ["log_id"]
isOneToOne: true
      referencedRelation: "dated_ratings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "log_import_refs_log_id_fkey"
      columns: ["log_id"]
isOneToOne: true
      referencedRelation: "logs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "log_import_refs_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"log_review_removals": {
                  Row: {
                    "log_id": number,"removed_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "log_id": number,"removed_at"?: string
                  }
                  Update: {
                    "log_id"?: number,"removed_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "log_review_removals_log_id_fkey"
      columns: ["log_id"]
isOneToOne: true
      referencedRelation: "dated_ratings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "log_review_removals_log_id_fkey"
      columns: ["log_id"]
isOneToOne: true
      referencedRelation: "logs"
      referencedColumns: ["id"]
    }
                  ]
                },"log_revisions": {
                  Row: {
                    "contains_spoilers": boolean,"id": number,"log_id": number,"rating": number | null,"review": string | null,"revised_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "contains_spoilers": boolean,"id"?: never,"log_id": number,"rating"?: number | null,"review"?: string | null,"revised_at"?: string
                  }
                  Update: {
                    "contains_spoilers"?: boolean,"id"?: never,"log_id"?: number,"rating"?: number | null,"review"?: string | null,"revised_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "log_revisions_log_id_fkey"
      columns: ["log_id"]
isOneToOne: false
      referencedRelation: "dated_ratings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "log_revisions_log_id_fkey"
      columns: ["log_id"]
isOneToOne: false
      referencedRelation: "logs"
      referencedColumns: ["id"]
    }
                  ]
                },"logs": {
                  Row: {
                    "contains_spoilers": boolean,"created_at": string,"id": number,"imported_at": string | null,"is_rewatch": boolean,"kind": string,"liked": boolean,"rated_at": string | null,"rating": number | null,"review": string | null,"season_id": number | null,"source": string,"spoiler_auto": boolean,"title_id": number,"updated_at": string,"user_id": string,"watched_on": string,"watched_through_season": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "contains_spoilers"?: boolean,"created_at"?: string,"id"?: never,"imported_at"?: string | null,"is_rewatch"?: boolean,"kind": string,"liked"?: boolean,"rated_at"?: string | null,"rating"?: number | null,"review"?: string | null,"season_id"?: number | null,"source"?: string,"spoiler_auto"?: boolean,"title_id": number,"updated_at"?: string,"user_id": string,"watched_on"?: string,"watched_through_season"?: number | null
                  }
                  Update: {
                    "contains_spoilers"?: boolean,"created_at"?: string,"id"?: never,"imported_at"?: string | null,"is_rewatch"?: boolean,"kind"?: string,"liked"?: boolean,"rated_at"?: string | null,"rating"?: number | null,"review"?: string | null,"season_id"?: number | null,"source"?: string,"spoiler_auto"?: boolean,"title_id"?: number,"updated_at"?: string,"user_id"?: string,"watched_on"?: string,"watched_through_season"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "logs_season_id_fkey"
      columns: ["season_id"]
isOneToOne: false
      referencedRelation: "seasons"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "logs_title_id_fkey"
      columns: ["title_id"]
isOneToOne: false
      referencedRelation: "titles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "logs_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"moderation_actions": {
                  Row: {
                    "action": string,"automatic": boolean,"check_id": number | null,"comment_id": number | null,"created_at": string,"ends_at": string | null,"id": number,"idea_id": number | null,"list_id": number | null,"log_id": number | null,"rating_hold_id": number | null,"reason": string | null,"snapshot": Json | null,"staff_id": string | null,"target_kind": string | null,"target_user_id": string | null,"undone_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"automatic"?: boolean,"check_id"?: number | null,"comment_id"?: number | null,"created_at"?: string,"ends_at"?: string | null,"id"?: never,"idea_id"?: number | null,"list_id"?: number | null,"log_id"?: number | null,"rating_hold_id"?: number | null,"reason"?: string | null,"snapshot"?: Json | null,"staff_id"?: string | null,"target_kind"?: string | null,"target_user_id"?: string | null,"undone_at"?: string | null
                  }
                  Update: {
                    "action"?: string,"automatic"?: boolean,"check_id"?: number | null,"comment_id"?: number | null,"created_at"?: string,"ends_at"?: string | null,"id"?: never,"idea_id"?: number | null,"list_id"?: number | null,"log_id"?: number | null,"rating_hold_id"?: number | null,"reason"?: string | null,"snapshot"?: Json | null,"staff_id"?: string | null,"target_kind"?: string | null,"target_user_id"?: string | null,"undone_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "moderation_actions_staff_id_fkey"
      columns: ["staff_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "moderation_actions_target_user_id_fkey"
      columns: ["target_user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"muted_words": {
                  Row: {
                    "created_at": string,"phrase": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"phrase": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"phrase"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "muted_words_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"mutes": {
                  Row: {
                    "created_at": string,"muted_id": string,"muter_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"muted_id": string,"muter_id": string
                  }
                  Update: {
                    "created_at"?: string,"muted_id"?: string,"muter_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "mutes_muted_id_fkey"
      columns: ["muted_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mutes_muter_id_fkey"
      columns: ["muter_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"notification_settings": {
                  Row: {
                    "enabled": boolean,"kind": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "enabled": boolean,"kind": string,"user_id": string
                  }
                  Update: {
                    "enabled"?: boolean,"kind"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notification_settings_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"notifications": {
                  Row: {
                    "actor_id": string,"comment_id": number | null,"created_at": string,"id": number,"kind": string,"list_id": number | null,"log_id": number | null,"read_at": string | null,"recipient_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id": string,"comment_id"?: number | null,"created_at"?: string,"id"?: never,"kind": string,"list_id"?: number | null,"log_id"?: number | null,"read_at"?: string | null,"recipient_id": string
                  }
                  Update: {
                    "actor_id"?: string,"comment_id"?: number | null,"created_at"?: string,"id"?: never,"kind"?: string,"list_id"?: number | null,"log_id"?: number | null,"read_at"?: string | null,"recipient_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_comment_id_fkey"
      columns: ["comment_id"]
isOneToOne: false
      referencedRelation: "comments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_list_id_fkey"
      columns: ["list_id"]
isOneToOne: false
      referencedRelation: "lists"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_log_id_fkey"
      columns: ["log_id"]
isOneToOne: false
      referencedRelation: "dated_ratings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_log_id_fkey"
      columns: ["log_id"]
isOneToOne: false
      referencedRelation: "logs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_recipient_id_fkey"
      columns: ["recipient_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"people": {
                  Row: {
                    "biography": string | null,"birthday": string | null,"created_at": string,"deathday": string | null,"details_synced_at": string | null,"id": number,"known_for_department": string | null,"name": string,"popularity": number,"profile_path": string | null,"search_text": string | null,"slug": string,"tmdb_id": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "biography"?: string | null,"birthday"?: string | null,"created_at"?: string,"deathday"?: string | null,"details_synced_at"?: string | null,"id"?: never,"known_for_department"?: string | null,"name": string,"popularity"?: number,"profile_path"?: string | null,"search_text"?: never,"slug": string,"tmdb_id": number,"updated_at"?: string
                  }
                  Update: {
                    "biography"?: string | null,"birthday"?: string | null,"created_at"?: string,"deathday"?: string | null,"details_synced_at"?: string | null,"id"?: never,"known_for_department"?: string | null,"name"?: string,"popularity"?: number,"profile_path"?: string | null,"search_text"?: never,"slug"?: string,"tmdb_id"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "avatar_url": string | null,"bio": string | null,"comment_permission": string,"country_code": string,"created_at": string,"display_name": string | null,"early_access": boolean,"id": string,"is_founding_member": boolean,"is_private": boolean,"onboarded_at": string | null,"supporter": boolean,"updated_at": string,"username": string | null,"username_changed_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_url"?: string | null,"bio"?: string | null,"comment_permission"?: string,"country_code"?: string,"created_at"?: string,"display_name"?: string | null,"early_access"?: boolean,"id": string,"is_founding_member"?: boolean,"is_private"?: boolean,"onboarded_at"?: string | null,"supporter"?: boolean,"updated_at"?: string,"username"?: string | null,"username_changed_at"?: string | null
                  }
                  Update: {
                    "avatar_url"?: string | null,"bio"?: string | null,"comment_permission"?: string,"country_code"?: string,"created_at"?: string,"display_name"?: string | null,"early_access"?: boolean,"id"?: string,"is_founding_member"?: boolean,"is_private"?: boolean,"onboarded_at"?: string | null,"supporter"?: boolean,"updated_at"?: string,"username"?: string | null,"username_changed_at"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"rating_hold_logs": {
                  Row: {
                    "hold_id": number,"log_id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "hold_id": number,"log_id": number
                  }
                  Update: {
                    "hold_id"?: number,"log_id"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "rating_hold_logs_hold_id_fkey"
      columns: ["hold_id"]
isOneToOne: false
      referencedRelation: "rating_holds"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "rating_hold_logs_log_id_fkey"
      columns: ["log_id"]
isOneToOne: false
      referencedRelation: "dated_ratings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "rating_hold_logs_log_id_fkey"
      columns: ["log_id"]
isOneToOne: false
      referencedRelation: "logs"
      referencedColumns: ["id"]
    }
                  ]
                },"rating_holds": {
                  Row: {
                    "created_at": string,"decided_at": string | null,"id": number,"imported": boolean,"joins_from": string,"last_rating_at": string,"stats": NonNullable<Json>,"status": string,"title_id": number,"window_end": string,"window_start": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"decided_at"?: string | null,"id"?: never,"imported"?: boolean,"joins_from": string,"last_rating_at": string,"stats"?: NonNullable<Json>,"status"?: string,"title_id": number,"window_end": string,"window_start": string
                  }
                  Update: {
                    "created_at"?: string,"decided_at"?: string | null,"id"?: never,"imported"?: boolean,"joins_from"?: string,"last_rating_at"?: string,"stats"?: NonNullable<Json>,"status"?: string,"title_id"?: number,"window_end"?: string,"window_start"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "rating_holds_title_id_fkey"
      columns: ["title_id"]
isOneToOne: false
      referencedRelation: "titles"
      referencedColumns: ["id"]
    }
                  ]
                },"recs_history": {
                  Row: {
                    "dismissed": string | null,"first_shown_at": string,"method": string,"row_kind": string,"tapped_at": string | null,"title_id": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "dismissed"?: string | null,"first_shown_at": string,"method": string,"row_kind": string,"tapped_at"?: string | null,"title_id": number,"user_id": string
                  }
                  Update: {
                    "dismissed"?: string | null,"first_shown_at"?: string,"method"?: string,"row_kind"?: string,"tapped_at"?: string | null,"title_id"?: number,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "recs_history_title_id_fkey"
      columns: ["title_id"]
isOneToOne: false
      referencedRelation: "titles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "recs_history_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"recs_marks": {
                  Row: {
                    "created_at": string,"mark": string,"title_id": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"mark": string,"title_id": number,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"mark"?: string,"title_id"?: number,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "recs_marks_title_id_fkey"
      columns: ["title_id"]
isOneToOne: false
      referencedRelation: "titles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "recs_marks_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"recs_picks": {
                  Row: {
                    "anchor_title_id": number | null,"built_at": string,"differences": (string)[],"feeling": string | null,"method": string,"position": number,"reason_kind": string,"row_kind": string,"score": number,"tapped_at": string | null,"title_id": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "anchor_title_id"?: number | null,"built_at"?: string,"differences"?: (string)[],"feeling"?: string | null,"method"?: string,"position": number,"reason_kind": string,"row_kind": string,"score": number,"tapped_at"?: string | null,"title_id": number,"user_id": string
                  }
                  Update: {
                    "anchor_title_id"?: number | null,"built_at"?: string,"differences"?: (string)[],"feeling"?: string | null,"method"?: string,"position"?: number,"reason_kind"?: string,"row_kind"?: string,"score"?: number,"tapped_at"?: string | null,"title_id"?: number,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "recs_picks_anchor_title_id_fkey"
      columns: ["anchor_title_id"]
isOneToOne: false
      referencedRelation: "titles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "recs_picks_title_id_fkey"
      columns: ["title_id"]
isOneToOne: false
      referencedRelation: "titles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "recs_picks_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"recs_pool": {
                  Row: {
                    "added_at": string,"title_id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "added_at"?: string,"title_id": number
                  }
                  Update: {
                    "added_at"?: string,"title_id"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "recs_pool_title_id_fkey"
      columns: ["title_id"]
isOneToOne: true
      referencedRelation: "titles"
      referencedColumns: ["id"]
    }
                  ]
                },"recs_users": {
                  Row: {
                    "built_at": string | null,"kicked_at": string | null,"last_home_at": string | null,"user_id": string,"wanted_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "built_at"?: string | null,"kicked_at"?: string | null,"last_home_at"?: string | null,"user_id": string,"wanted_at"?: string | null
                  }
                  Update: {
                    "built_at"?: string | null,"kicked_at"?: string | null,"last_home_at"?: string | null,"user_id"?: string,"wanted_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "recs_users_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"reports": {
                  Row: {
                    "comment_id": number | null,"created_at": string,"id": number,"idea_id": number | null,"list_id": number | null,"log_id": number | null,"note": string | null,"reason": string,"reporter_id": string | null,"resolved_at": string | null,"snapshot": NonNullable<Json>,"status": string,"target_kind": string,"target_user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "comment_id"?: number | null,"created_at"?: string,"id"?: never,"idea_id"?: number | null,"list_id"?: number | null,"log_id"?: number | null,"note"?: string | null,"reason": string,"reporter_id"?: string | null,"resolved_at"?: string | null,"snapshot": NonNullable<Json>,"status"?: string,"target_kind": string,"target_user_id": string
                  }
                  Update: {
                    "comment_id"?: number | null,"created_at"?: string,"id"?: never,"idea_id"?: number | null,"list_id"?: number | null,"log_id"?: number | null,"note"?: string | null,"reason"?: string,"reporter_id"?: string | null,"resolved_at"?: string | null,"snapshot"?: NonNullable<Json>,"status"?: string,"target_kind"?: string,"target_user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reports_comment_id_fkey"
      columns: ["comment_id"]
isOneToOne: false
      referencedRelation: "comments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reports_idea_id_fkey"
      columns: ["idea_id"]
isOneToOne: false
      referencedRelation: "ideas"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reports_list_id_fkey"
      columns: ["list_id"]
isOneToOne: false
      referencedRelation: "lists"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reports_log_id_fkey"
      columns: ["log_id"]
isOneToOne: false
      referencedRelation: "dated_ratings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reports_log_id_fkey"
      columns: ["log_id"]
isOneToOne: false
      referencedRelation: "logs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reports_reporter_id_fkey"
      columns: ["reporter_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reports_target_user_id_fkey"
      columns: ["target_user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"reserved_usernames": {
                  Row: {
                    "name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "name": string
                  }
                  Update: {
                    "name"?: string
                  }
                  Relationships: [
                    
                  ]
                },"review_likes": {
                  Row: {
                    "created_at": string,"log_id": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"log_id": number,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"log_id"?: number,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "review_likes_log_id_fkey"
      columns: ["log_id"]
isOneToOne: false
      referencedRelation: "dated_ratings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "review_likes_log_id_fkey"
      columns: ["log_id"]
isOneToOne: false
      referencedRelation: "logs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "review_likes_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"seasons": {
                  Row: {
                    "air_date": string | null,"episode_count": number | null,"id": number,"name": string | null,"overview": string | null,"poster_path": string | null,"season_number": number,"title_id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "air_date"?: string | null,"episode_count"?: number | null,"id"?: never,"name"?: string | null,"overview"?: string | null,"poster_path"?: string | null,"season_number": number,"title_id": number
                  }
                  Update: {
                    "air_date"?: string | null,"episode_count"?: number | null,"id"?: never,"name"?: string | null,"overview"?: string | null,"poster_path"?: string | null,"season_number"?: number,"title_id"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "seasons_title_id_fkey"
      columns: ["title_id"]
isOneToOne: false
      referencedRelation: "titles"
      referencedColumns: ["id"]
    }
                  ]
                },"staff": {
                  Row: {
                    "created_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "staff_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"streaming_providers": {
                  Row: {
                    "country_code": string,"display_priority": number | null,"id": number,"logo_path": string | null,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "country_code"?: string,"display_priority"?: number | null,"id": number,"logo_path"?: string | null,"name": string
                  }
                  Update: {
                    "country_code"?: string,"display_priority"?: number | null,"id"?: number,"logo_path"?: string | null,"name"?: string
                  }
                  Relationships: [
                    
                  ]
                },"title_availability": {
                  Row: {
                    "country_code": string,"display_priority": number | null,"kind": string,"provider_id": number,"provider_name": string,"title_id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "country_code": string,"display_priority"?: number | null,"kind": string,"provider_id": number,"provider_name": string,"title_id": number
                  }
                  Update: {
                    "country_code"?: string,"display_priority"?: number | null,"kind"?: string,"provider_id"?: number,"provider_name"?: string,"title_id"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "title_availability_title_id_fkey"
      columns: ["title_id"]
isOneToOne: false
      referencedRelation: "titles"
      referencedColumns: ["id"]
    }
                  ]
                },"title_extras": {
                  Row: {
                    "extras_synced_at": string,"fingerprint_text": string,"keywords": (string)[],"origin_countries": (string)[],"title_id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "extras_synced_at"?: string,"fingerprint_text": string,"keywords"?: (string)[],"origin_countries"?: (string)[],"title_id": number
                  }
                  Update: {
                    "extras_synced_at"?: string,"fingerprint_text"?: string,"keywords"?: (string)[],"origin_countries"?: (string)[],"title_id"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "title_extras_title_id_fkey"
      columns: ["title_id"]
isOneToOne: true
      referencedRelation: "titles"
      referencedColumns: ["id"]
    }
                  ]
                },"title_fingerprints": {
                  Row: {
                    "created_at": string,"embedding": unknown,"model": string,"text_md5": string,"title_id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"embedding": unknown,"model": string,"text_md5": string,"title_id": number
                  }
                  Update: {
                    "created_at"?: string,"embedding"?: unknown,"model"?: string,"text_md5"?: string,"title_id"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "title_fingerprints_title_id_fkey"
      columns: ["title_id"]
isOneToOne: true
      referencedRelation: "titles"
      referencedColumns: ["id"]
    }
                  ]
                },"titles": {
                  Row: {
                    "backdrop_path": string | null,"budget": number | null,"certification": string | null,"created_at": string,"details_synced_at": string | null,"genres": (string)[],"id": number,"last_air_date": string | null,"media_type": string,"name": string,"number_of_seasons": number | null,"original_language": string | null,"original_name": string | null,"overview": string | null,"popularity": number,"poster_path": string | null,"release_date": string | null,"revenue": number | null,"runtime_minutes": number | null,"search_text": string | null,"slug": string,"status": string | null,"tagline": string | null,"tmdb_id": number,"trailer_youtube_key": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "backdrop_path"?: string | null,"budget"?: number | null,"certification"?: string | null,"created_at"?: string,"details_synced_at"?: string | null,"genres"?: (string)[],"id"?: never,"last_air_date"?: string | null,"media_type": string,"name": string,"number_of_seasons"?: number | null,"original_language"?: string | null,"original_name"?: string | null,"overview"?: string | null,"popularity"?: number,"poster_path"?: string | null,"release_date"?: string | null,"revenue"?: number | null,"runtime_minutes"?: number | null,"search_text"?: never,"slug": string,"status"?: string | null,"tagline"?: string | null,"tmdb_id": number,"trailer_youtube_key"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "backdrop_path"?: string | null,"budget"?: number | null,"certification"?: string | null,"created_at"?: string,"details_synced_at"?: string | null,"genres"?: (string)[],"id"?: never,"last_air_date"?: string | null,"media_type"?: string,"name"?: string,"number_of_seasons"?: number | null,"original_language"?: string | null,"original_name"?: string | null,"overview"?: string | null,"popularity"?: number,"poster_path"?: string | null,"release_date"?: string | null,"revenue"?: number | null,"runtime_minutes"?: number | null,"search_text"?: never,"slug"?: string,"status"?: string | null,"tagline"?: string | null,"tmdb_id"?: number,"trailer_youtube_key"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"top5_picks": {
                  Row: {
                    "created_at": string,"episode_id": number,"log_id": number,"note": string | null,"rank": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"episode_id": number,"log_id": number,"note"?: string | null,"rank": number
                  }
                  Update: {
                    "created_at"?: string,"episode_id"?: number,"log_id"?: number,"note"?: string | null,"rank"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "top5_picks_episode_id_fkey"
      columns: ["episode_id"]
isOneToOne: false
      referencedRelation: "episodes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "top5_picks_log_id_fkey"
      columns: ["log_id"]
isOneToOne: false
      referencedRelation: "dated_ratings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "top5_picks_log_id_fkey"
      columns: ["log_id"]
isOneToOne: false
      referencedRelation: "logs"
      referencedColumns: ["id"]
    }
                  ]
                },"user_streaming_services": {
                  Row: {
                    "provider_id": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "provider_id": number,"user_id": string
                  }
                  Update: {
                    "provider_id"?: number,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_streaming_services_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "streaming_providers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "user_streaming_services_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"username_holds": {
                  Row: {
                    "held_until": string,"name": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "held_until": string,"name": string,"user_id": string
                  }
                  Update: {
                    "held_until"?: string,"name"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "username_holds_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"watchlist": {
                  Row: {
                    "added_at": string,"title_id": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "added_at"?: string,"title_id": number,"user_id": string
                  }
                  Update: {
                    "added_at"?: string,"title_id"?: number,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "watchlist_title_id_fkey"
      columns: ["title_id"]
isOneToOne: false
      referencedRelation: "titles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "watchlist_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            "dated_ratings": {
                  Row: {
                    "created_at": string,"given_at": string | null,"id": number,"imported": boolean | null,"rating": number | null,"title_id": number,"user_id": string,"watched_on": string
                  }
                  ComputedFields: never
                  Insert: {
                           "created_at"?: string | null,"given_at"?: never,"id"?: number | null,"imported"?: never,"rating"?: number | null,"title_id"?: number | null,"user_id"?: string | null,"watched_on"?: string | null
                         }
                        Update: {
                           "created_at"?: string | null,"given_at"?: never,"id"?: number | null,"imported"?: never,"rating"?: number | null,"title_id"?: number | null,"user_id"?: string | null,"watched_on"?: string | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "logs_title_id_fkey"
      columns: ["title_id"]
isOneToOne: false
      referencedRelation: "titles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "logs_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Functions: {
            "account_standing":
{ Args: { "p_user": string }; Returns: string
                           },
"add_muted_word":
{ Args: { "p_phrase": string }; Returns: undefined
                           },
"add_to_list":
{ Args: { "p_list_id": number,"p_note"?: string,"p_title_id": number }; Returns: undefined
                           },
"answer_follow_request":
{ Args: { "p_accept": boolean,"p_username": string }; Returns: undefined
                           },
"answer_list_invite":
{ Args: { "p_accept": boolean,"p_list_id": number }; Returns: undefined
                           },
"apply_import_item":
{ Args: { "p_item": number,"p_title": number }; Returns: string
                           },
"apply_import_item_inner":
{ Args: { "p_item": number,"p_title": number }; Returns: string
                           },
"are_friends":
{ Args: { "p_a": string,"p_b": string }; Returns: boolean
                           },
"assert_agreed":
{ Args: { "p_user": string }; Returns: undefined
                           },
"assert_can_post":
{ Args: { "p_user": string }; Returns: undefined
                           },
"best_episodes":
{ Args: { "p_limit"?: number,"p_title_id": number }; Returns: {
              "episode_id": number,"episode_number": number,"fans": number,"lists_total": number,"name": string,"points": number,"season_number": number,"share": number,"still_path": string
            }[]
                           },
"billing_apply_subscription":
{ Args: { "p_cancel_at_period_end": boolean,"p_customer": string,"p_event_at": string,"p_period_end": string,"p_price": string,"p_status": string,"p_subscription": string }; Returns: boolean
                           },
"billing_customer_for":
{ Args: { "p_user": string }; Returns: string
                           },
"billing_set_customer":
{ Args: { "p_customer": string,"p_user": string }; Returns: undefined
                           },
"billing_user_for_customer":
{ Args: { "p_customer": string }; Returns: string
                           },
"block_user":
{ Args: { "p_username": string }; Returns: undefined
                           },
"can_delete_comment":
{ Args: { "p_comment_id": number }; Returns: boolean
                           },
"can_edit_list":
{ Args: { "p_list_id": number }; Returns: boolean
                           },
"can_see_user":
{ Args: { "p_owner": string }; Returns: boolean
                           },
"can_user_see_user":
{ Args: { "p_owner": string,"p_viewer": string }; Returns: boolean
                           },
"cancel_import":
{ Args: { "p_job": number }; Returns: undefined
                           },
"case_at_risk":
{ Args: { "p_key": string,"p_kind": string,"p_user": string }; Returns: boolean
                           },
"case_text":
{ Args: { "p_kind": string,"p_snapshot": Json }; Returns: string
                           },
"catalog_replace_list":
{ Args: { "list_key": string,"title_ids": (number)[] }; Returns: undefined
                           },
"catalog_set_availability":
{ Args: { "p_rows": Json,"p_title": number }; Returns: number
                           },
"catalog_slug":
{ Args: { "input": string }; Returns: string
                           },
"catalog_upsert":
{ Args: { "bundle": Json }; Returns: number
                           },
"catalog_upsert_person":
{ Args: { "payload": Json }; Returns: number
                           },
"catalog_upsert_stubs":
{ Args: { "stubs": Json }; Returns: number[]
                           },
"check_approve":
{ Args: { "p_check": Omit<Database["public"]['Tables']["content_checks"]['Row'], Database["public"]['Tables']["content_checks"]['ComputedFields']> }; Returns: undefined
                           },
"check_auto_removal":
{ Args: { "p_check": Omit<Database["public"]['Tables']["content_checks"]['Row'], Database["public"]['Tables']["content_checks"]['ComputedFields']> }; Returns: number
                           },
"check_body":
{ Args: { "p_check": Omit<Database["public"]['Tables']["content_checks"]['Row'], Database["public"]['Tables']["content_checks"]['ComputedFields']> }; Returns: string
                           },
"check_context":
{ Args: { "p_check": Omit<Database["public"]['Tables']["content_checks"]['Row'], Database["public"]['Tables']["content_checks"]['ComputedFields']> }; Returns: Json
                           },
"check_has_strike":
{ Args: { "p_check": Omit<Database["public"]['Tables']["content_checks"]['Row'], Database["public"]['Tables']["content_checks"]['ComputedFields']> }; Returns: boolean
                           },
"check_hidden":
{ Args: { "p_check": Omit<Database["public"]['Tables']["content_checks"]['Row'], Database["public"]['Tables']["content_checks"]['ComputedFields']> }; Returns: boolean
                           },
"check_hide":
{ Args: { "p_check": Omit<Database["public"]['Tables']["content_checks"]['Row'], Database["public"]['Tables']["content_checks"]['ComputedFields']> }; Returns: undefined
                           },
"check_lock":
{ Args: { "p_id": number }; Returns: {
              "attempts": number,
"busy_retries": number,
"comment_id": number | null,
"created_at": string,
"episode_id": number | null,
"held_body": string | null,
"id": number,
"idea_id": number | null,
"kind": string,
"lease_until": string | null,
"list_id": number | null,
"log_id": number | null,
"needs_support": boolean,
"priority": number,
"reason": string | null,
"shown_early": boolean,
"status": string,
"target_key": string,
"title_id": number | null,
"updated_at": string,
"user_id": string,
"version": number
            }
                          SetofOptions: {
        from: "*"
        to: "content_checks"
        isOneToOne: true
        isSetofReturn: false
      } },
"check_reject":
{ Args: { "p_check": Omit<Database["public"]['Tables']["content_checks"]['Row'], Database["public"]['Tables']["content_checks"]['ComputedFields']>,"p_reason": string,"p_staff": string,"p_strike"?: string }; Returns: undefined
                           },
"check_report_reason":
{ Args: { "p_reason": string }; Returns: string
                           },
"check_show":
{ Args: { "p_check": Omit<Database["public"]['Tables']["content_checks"]['Row'], Database["public"]['Tables']["content_checks"]['ComputedFields']> }; Returns: undefined
                           },
"check_target_key":
{ Args: { "p_comment_id"?: number,"p_episode_id"?: number,"p_idea_id"?: number,"p_kind": string,"p_list_id"?: number,"p_log_id"?: number,"p_title_id"?: number,"p_user": string }; Returns: string
                           },
"check_to_staff":
{ Args: { "p_check": Omit<Database["public"]['Tables']["content_checks"]['Row'], Database["public"]['Tables']["content_checks"]['ComputedFields']>,"p_reason": string }; Returns: undefined
                           },
"check_tries_used":
{ Args: { "p_check": Omit<Database["public"]['Tables']["content_checks"]['Row'], Database["public"]['Tables']["content_checks"]['ComputedFields']> }; Returns: boolean
                           },
"check_write":
{ Args: { "p_check": Omit<Database["public"]['Tables']["content_checks"]['Row'], Database["public"]['Tables']["content_checks"]['ComputedFields']>,"p_text": string }; Returns: undefined
                           },
"checks_ask_claude":
{ Args: { "p_id": number,"p_purpose": string,"p_version": number }; Returns: Json
                           },
"checks_backfill":
{ Args: { "p_limit": number }; Returns: number
                           },
"checks_claim":
{ Args: { "p_lease_seconds": number,"p_limit": number }; Returns: {
              "body": string,"context": Json,"has_link": boolean,"id": number,"kind": string,"new_account": boolean,"repeated": boolean,"status": string,"version": number
            }[]
                           },
"checks_finish":
{ Args: { "p_id": number,"p_outcome": string,"p_reason": string,"p_spoiler"?: boolean,"p_version": number }; Returns: boolean
                           },
"checks_free_ok":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"checks_release_all_held":
{ Args: { "p_limit": number }; Returns: number
                           },
"checks_release_overdue":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"checks_triage_next":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"checks_triage_save":
{ Args: { "p_case_key": string,"p_hash": string,"p_note": string,"p_severity": number }; Returns: boolean
                           },
"checks_wake":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"claim_import_job":
{ Args: { "p_job"?: number,"p_lease_seconds"?: number }; Returns: number
                           },
"claim_username":
{ Args: { "desired": string }; Returns: {
              "avatar_url": string | null,
"bio": string | null,
"comment_permission": string,
"country_code": string,
"created_at": string,
"display_name": string | null,
"early_access": boolean,
"id": string,
"is_founding_member": boolean,
"is_private": boolean,
"onboarded_at": string | null,
"supporter": boolean,
"updated_at": string,
"username": string | null,
"username_changed_at": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "profiles"
        isOneToOne: true
        isSetofReturn: false
      } },
"claude_person_ok":
{ Args: { "p_purpose": string,"p_user": string }; Returns: boolean
                           },
"claude_reserve":
{ Args: { "p_purpose": string }; Returns: boolean
                           },
"clear_auto_spoiler":
{ Args: { "p_log_id": number }; Returns: undefined
                           },
"comment_send_notifications":
{ Args: { "p_comment_id": number }; Returns: undefined
                           },
"comment_visible_to_me":
{ Args: { "p_comment_id": number }; Returns: boolean
                           },
"complete_onboarding":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"contains_link":
{ Args: { "p_text": string }; Returns: boolean
                           },
"create_list":
{ Args: { "p_collaborative"?: boolean,"p_description"?: string,"p_name": string,"p_ranked"?: boolean }; Returns: number
                           },
"create_notification":
{ Args: { "p_actor": string,"p_comment_id"?: number,"p_kind": string,"p_list_id"?: number,"p_log_id"?: number,"p_recipient": string }; Returns: boolean
                           },
"defer_import_item":
{ Args: { "p_item": number,"p_reason": string }; Returns: string
                           },
"delete_comment":
{ Args: { "p_comment_id": number }; Returns: undefined
                           },
"delete_list":
{ Args: { "p_list_id": number }; Returns: undefined
                           },
"delete_my_account":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"drop_check":
{ Args: { "p_comment_id"?: number,"p_episode_id"?: number,"p_idea_id"?: number,"p_kind": string,"p_list_id"?: number,"p_log_id"?: number,"p_title_id"?: number,"p_user": string }; Returns: undefined
                           },
"enqueue_check":
{ Args: { "p_comment_id"?: number,"p_episode_id"?: number,"p_held"?: string,"p_idea_id"?: number,"p_kind": string,"p_list_id"?: number,"p_log_id"?: number,"p_title_id"?: number,"p_user": string }; Returns: undefined
                           },
"entry_count":
{ Args: { "": Database["public"]['Tables']["lists"]['Row'] }; Returns: { error: true } & "the function public.entry_count with parameter or with a single unnamed json/jsonb parameter, but no matches were found in the schema cache"
                           },
"export_my_data":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"feed":
{ Args: { "p_before_at"?: string,"p_before_key"?: string,"p_limit"?: number }; Returns: {
              "actor_id": string,"at": string,"avatar_url": string,"contains_spoilers": boolean,"display_name": string,"key": string,"kind": string,"list_count": number,"list_id": number,"list_name": string,"log_id": number,"media_type": string,"poster_path": string,"rating": number,"review": string,"title_id": number,"title_name": string,"tmdb_id": number,"username": string
            }[]
                           },
"finish_import_job":
{ Args: { "p_job": number }; Returns: string
                           },
"follow_counts":
{ Args: { "p_user": string }; Returns: {
              "followers": number,"following": number
            }[]
                           },
"follow_user":
{ Args: { "p_username": string }; Returns: string
                           },
"get_idea":
{ Args: { "p_id": number }; Returns: Json
                           },
"get_my_picks":
{ Args: { "p_limit"?: number,"p_row": string }; Returns: Json
                           },
"get_watchlist_on_my_services":
{ Args: { "p_before_added_at"?: string,"p_before_title"?: number,"p_limit"?: number }; Returns: {
              "added_at": string,"title_id": number
            }[]
                           },
"has_billing_account":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"held_text":
{ Args: { "p_episode_id"?: number,"p_kind": string,"p_list_id"?: number,"p_log_id"?: number,"p_title_id"?: number,"p_user": string }; Returns: string
                           },
"held_text_limit":
{ Args: { "p_kind": string }; Returns: number
                           },
"hide_comment":
{ Args: { "p_comment_id": number,"p_hidden": boolean }; Returns: undefined
                           },
"hold_text":
{ Args: { "p_episode_id"?: number,"p_kind": string,"p_list_id"?: number,"p_log_id"?: number,"p_new": string,"p_old": string,"p_title_id"?: number,"p_user": string }; Returns: string
                           },
"idea_visible":
{ Args: { "p_idea": Omit<Database["public"]['Tables']["ideas"]['Row'], Database["public"]['Tables']["ideas"]['ComputedFields']>,"p_viewer": string }; Returns: boolean
                           },
"immutable_unaccent":
{ Args: { "": string }; Returns: string
                           },
"import_local_title":
{ Args: { "p_media": string,"p_name": string,"p_year": number }; Returns: {
              "id": number,"tmdb_id": number
            }[]
                           },
"import_normalize":
{ Args: { "p_name": string }; Returns: string
                           },
"import_recount":
{ Args: { "p_job": number }; Returns: undefined
                           },
"import_status":
{ Args: { "p_job": number }; Returns: {
              "applied": number,"finished_at": string,"skipped": number,"status": string,"total": number,"unmatched": number
            }[]
                           },
"invite_collaborator":
{ Args: { "p_list_id": number,"p_username": string }; Returns: undefined
                           },
"is_blocked_between":
{ Args: { "p_a": string,"p_b": string }; Returns: boolean
                           },
"is_muted_by_me":
{ Args: { "p_user": string }; Returns: boolean
                           },
"is_new_account":
{ Args: { "p_user": string }; Returns: boolean
                           },
"is_staff":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"join_agree":
{ Args: { "p_checks": boolean,"p_month": number,"p_terms": boolean,"p_year": number }; Returns: string
                           },
"latest_import":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"leave_list":
{ Args: { "p_list_id": number }; Returns: undefined
                           },
"legal_publish":
{ Args: { "p_body": string,"p_slug": string,"p_title": string }; Returns: number
                           },
"legal_set_join":
{ Args: { "p_ask_again"?: boolean,"p_on": boolean }; Returns: undefined
                           },
"list_entry_adders":
{ Args: { "p_list_id": number }; Returns: {
              "title_id": number,"username": string
            }[]
                           },
"list_ideas":
{ Args: { "p_limit"?: number,"p_offset"?: number,"p_tab": string }; Returns: {
              "author_supporter": boolean,"author_username": string,"body": string,"created_at": string,"held": boolean,"id": number,"is_team": boolean,"status": string,"title": string,"voted": boolean,"votes": number
            }[]
                           },
"list_invite_send":
{ Args: { "p_list_id": number,"p_user": string }; Returns: undefined
                           },
"list_like_count":
{ Args: { "p_list_id": number }; Returns: number
                           },
"lock_list_for_edit":
{ Args: { "p_list_id": number }; Returns: undefined
                           },
"mark_notices_seen":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"mark_notifications_read":
{ Args: { "p_before"?: string }; Returns: undefined
                           },
"mark_pick":
{ Args: { "p_mark": string,"p_title": number }; Returns: undefined
                           },
"match_import_item":
{ Args: { "p_item": number,"p_title": number }; Returns: undefined
                           },
"may_send_text":
{ Args: { "p_user": string }; Returns: boolean
                           },
"mod_act":
{ Args: { "p_case_key": string,"p_reason": string,"p_remove": boolean,"p_strike": string }; Returns: number
                           },
"mod_case":
{ Args: { "p_case_key": string }; Returns: Json
                           },
"mod_check_decide":
{ Args: { "p_approve": boolean,"p_id": number,"p_reason": string,"p_strike"?: string,"p_version": number }; Returns: undefined
                           },
"mod_checks_status":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"mod_date":
{ Args: { "p_at": string }; Returns: string
                           },
"mod_dismiss":
{ Args: { "p_case_key": string }; Returns: undefined
                           },
"mod_open_count":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"mod_queue":
{ Args: Record<PropertyKey, never>; Returns: {
              "case_key": string,"claude_note": string,"oldest_at": string,"preview": string,"report_count": number,"score": number,"target_kind": string,"target_user_id": string,"top_reason": string,"username": string
            }[]
                           },
"mod_ratings_decide":
{ Args: { "p_count": boolean,"p_id": number }; Returns: undefined
                           },
"mod_reason_label":
{ Args: { "p_reason": string }; Returns: string
                           },
"mod_recent":
{ Args: { "p_limit"?: number }; Returns: {
              "action": string,"automatic": boolean,"check_id": number,"created_at": string,"id": number,"preview": string,"reason": string,"target_kind": string,"undone_at": string,"username": string
            }[]
                           },
"mod_removal_notice":
{ Args: { "p_reason": string,"p_what": string }; Returns: string
                           },
"mod_strike":
{ Args: { "p_check_id"?: number,"p_kind": string,"p_reason": string,"p_staff": string,"p_strike": string,"p_user": string,"p_version"?: number }; Returns: Record<string, unknown>
                           },
"mod_sync_sign_in":
{ Args: { "p_user": string }; Returns: undefined
                           },
"mod_undo":
{ Args: { "p_action_id": number }; Returns: undefined
                           },
"more_like_this":
{ Args: { "p_limit"?: number,"p_title": number }; Returns: {
              "media_type": string,"name": string,"poster_path": string,"release_date": string,"slug": string,"title_id": number,"tmdb_id": number
            }[]
                           },
"must_agree":
{ Args: { "p_user": string }; Returns: boolean
                           },
"mute_user":
{ Args: { "p_username": string }; Returns: undefined
                           },
"my_blocks":
{ Args: Record<PropertyKey, never>; Returns: {
              "avatar_url": string,"created_at": string,"display_name": string,"username": string
            }[]
                           },
"my_hidden_picks":
{ Args: Record<PropertyKey, never>; Returns: {
              "created_at": string,"mark": string,"media_type": string,"name": string,"poster_path": string,"release_date": string,"slug": string,"title_id": number,"tmdb_id": number
            }[]
                           },
"my_mutes":
{ Args: Record<PropertyKey, never>; Returns: {
              "avatar_url": string,"created_at": string,"display_name": string,"username": string
            }[]
                           },
"my_notices":
{ Args: Record<PropertyKey, never>; Returns: {
              "created_at": string,
"id": number,
"message": string,
"seen_at": string | null,
"user_id": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "account_notices"
        isOneToOne: false
        isSetofReturn: true
      } },
"my_standing":
{ Args: Record<PropertyKey, never>; Returns: {
              "limited_until": string,"standing": string,"suspended_until": string
            }[]
                           },
"my_wrapped":
{ Args: { "p_year": number }; Returns: Json
                           },
"my_wrapped_years":
{ Args: Record<PropertyKey, never>; Returns: (number)[]
                           },
"needs_to_agree":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"on_shown_list":
{ Args: { "p_list_id": number }; Returns: boolean
                           },
"person_unavailable":
{ Args: { "p_user": string }; Returns: boolean
                           },
"post_comment":
{ Args: { "p_body": string,"p_list_id": number,"p_log_id": number }; Returns: number
                           },
"profile_relationship":
{ Args: { "p_username": string }; Returns: string
                           },
"profile_stats":
{ Args: { "p_username": string,"p_year"?: number }; Returns: Json
                           },
"rating_flood":
{ Args: { "p_all"?: boolean,"p_from": string,"p_hold": number,"p_imported": boolean,"p_title": number,"p_to": string }; Returns: {
              "flagged": boolean,"last_at": string,"stats": Json
            }[]
                           },
"rating_hold_add":
{ Args: { "p_from": string,"p_hold": number,"p_imported": boolean,"p_title": number,"p_to": string }; Returns: {
              "added": number,"last_at": string
            }[]
                           },
"rating_hold_reopen":
{ Args: { "p_hold": number }; Returns: undefined
                           },
"rating_hold_title":
{ Args: { "p_title": number }; Returns: string
                           },
"rating_holds_lock":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"ratings_scan":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"recs_anchor_ids":
{ Args: { "p_user": string }; Returns: {
              "title_id": number
            }[]
                           },
"recs_anchor_weights":
{ Args: { "p_user": string }; Returns: {
              "title_id": number,"weight": number
            }[]
                           },
"recs_build":
{ Args: { "p_user": string }; Returns: number
                           },
"recs_claim_kick":
{ Args: { "p_user": string }; Returns: boolean
                           },
"recs_extras_todo":
{ Args: { "p_max": number,"p_user"?: string }; Returns: {
              "media_type": string,"title_id": number,"tmdb_id": number
            }[]
                           },
"recs_extras_upsert":
{ Args: { "p_rows": Json }; Returns: number
                           },
"recs_fingerprint_todo":
{ Args: { "p_max": number,"p_user"?: string }; Returns: {
              "fingerprint_text": string,"title_id": number
            }[]
                           },
"recs_fingerprints_store":
{ Args: { "p_model": string,"p_rows": Json }; Returns: number
                           },
"recs_hidden_ids":
{ Args: { "p_user": string }; Returns: {
              "title_id": number
            }[]
                           },
"recs_on_my_service":
{ Args: { "p_title": number,"p_user": string }; Returns: boolean
                           },
"recs_pick_json":
{ Args: { "p_anchor": number,"p_differences": (string)[],"p_feeling": string,"p_reason_kind": string,"p_title": number,"p_user": string }; Returns: Json
                           },
"recs_pool_add":
{ Args: { "p_title_ids": (number)[] }; Returns: number
                           },
"recs_stats":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"recs_users_to_build":
{ Args: { "p_max": number }; Returns: (string)[]
                           },
"recs_watch":
{ Args: { "p_title": number,"p_user": string }; Returns: Json
                           },
"remove_collaborator":
{ Args: { "p_list_id": number,"p_username": string }; Returns: undefined
                           },
"remove_follower":
{ Args: { "p_username": string }; Returns: undefined
                           },
"remove_from_list":
{ Args: { "p_list_id": number,"p_title_id": number }; Returns: undefined
                           },
"remove_muted_word":
{ Args: { "p_phrase": string }; Returns: undefined
                           },
"reorder_list":
{ Args: { "p_list_id": number,"p_title_ids": (number)[] }; Returns: undefined
                           },
"report_content":
{ Args: { "p_id": string,"p_kind": string,"p_note": string,"p_reason": string }; Returns: undefined
                           },
"report_reason_weight":
{ Args: { "p_reason": string }; Returns: number
                           },
"report_text":
{ Args: { "p_kind": string,"p_snapshot": Json }; Returns: string
                           },
"review_like_count":
{ Args: { "p_log_id": number }; Returns: number
                           },
"save_favorites":
{ Args: { "p_media_type": string,"p_title_ids": (number)[] }; Returns: undefined
                           },
"save_top5":
{ Args: { "p_picks": Json,"p_title_id": number }; Returns: undefined
                           },
"search_catalog":
{ Args: { "max_results"?: number,"q": string }; Returns: {
              "id": number,"image_path": string,"kind": string,"media_type": string,"name": string,"score": number,"tmdb_id": number,"year": number
            }[]
                           },
"search_people_lists":
{ Args: { "max_results"?: number,"q": string }; Returns: {
              "avatar_url": string,"display_name": string,"kind": string,"list_count": number,"list_id": number,"list_name": string,"owner_username": string,"score": number,"user_id": string,"username": string
            }[]
                           },
"set_checks_timer":
{ Args: { "p_secret": string,"p_url": string }; Returns: undefined
                           },
"set_early_access":
{ Args: { "p_on": boolean }; Returns: undefined
                           },
"set_list_note":
{ Args: { "p_list_id": number,"p_note": string,"p_title_id": number }; Returns: undefined
                           },
"set_notification_setting":
{ Args: { "p_enabled": boolean,"p_kind": string }; Returns: undefined
                           },
"set_streaming_services":
{ Args: { "p_provider_ids": (number)[] }; Returns: undefined
                           },
"sitemap_best_episode_shows":
{ Args: Record<PropertyKey, never>; Returns: {
              "media_type": string,"name": string,"tmdb_id": number,"updated_at": string
            }[]
                           },
"sitemap_profiles":
{ Args: { "p_limit": number,"p_offset": number }; Returns: {
              "updated_at": string,"username": string
            }[]
                           },
"sitemap_profiles_count":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"skip_import_item":
{ Args: { "p_item": number }; Returns: undefined
                           },
"spoiler_cleared":
{ Args: { "p_log_id": number,"p_text": string }; Returns: undefined
                           },
"spoiler_worth_asking":
{ Args: { "p_check": Omit<Database["public"]['Tables']["content_checks"]['Row'], Database["public"]['Tables']["content_checks"]['ComputedFields']> }; Returns: boolean
                           },
"staff_merge_idea":
{ Args: { "p_from": number,"p_into": number }; Returns: undefined
                           },
"staff_remove_idea":
{ Args: { "p_id": number }; Returns: undefined
                           },
"staff_restore_idea":
{ Args: { "p_id": number }; Returns: undefined
                           },
"staff_set_idea_status":
{ Args: { "p_id": number,"p_status": string }; Returns: undefined
                           },
"start_import":
{ Args: { "p_items": Json,"p_lists": Json,"p_source": string }; Returns: number
                           },
"stats_episode_set":
{ Args: { "p_title": number,"p_user": string,"p_year": number }; Returns: {
              "episode_id": number,"minutes": number
            }[]
                           },
"stats_minutes":
{ Args: { "p_user": string,"p_year": number }; Returns: {
              "episodes": number,"movie_minutes": number,"tv_minutes": number
            }[]
                           },
"stats_minutes_for_show":
{ Args: { "p_title": number,"p_user": string,"p_year": number }; Returns: number
                           },
"suggest_idea":
{ Args: { "p_body": string,"p_title": string }; Returns: number
                           },
"supporter_counts":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"supporter_stats":
{ Args: { "p_year"?: number }; Returns: Json
                           },
"tap_pick":
{ Args: { "p_row": string,"p_title": number }; Returns: undefined
                           },
"text_hash":
{ Args: { "p_text": string }; Returns: string
                           },
"text_needs_check":
{ Args: { "p_user": string }; Returns: boolean
                           },
"timer_history_trim":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"title_rating_summary":
{ Args: { "p_title_id": number }; Returns: {
              "average": number,"histogram": (number)[],"total": number
            }[]
                           },
"title_reviews":
{ Args: { "p_limit"?: number,"p_offset"?: number,"p_title_id": number }; Returns: {
              "avatar_url": string,"contains_spoilers": boolean,"display_name": string,"is_rewatch": boolean,"like_count": number,"liked_by_me": boolean,"log_id": number,"rating": number,"review": string,"source": string,"user_id": string,"username": string,"watched_on": string
            }[]
                           },
"unblock_user":
{ Args: { "p_username": string }; Returns: undefined
                           },
"unfollow_user":
{ Args: { "p_username": string }; Returns: undefined
                           },
"unmark_pick":
{ Args: { "p_title": number }; Returns: undefined
                           },
"unmatched_import_items":
{ Args: { "p_job": number }; Returns: {
              "id": number,"kind": string,"media": string,"name": string,"year": number
            }[]
                           },
"unmute_user":
{ Args: { "p_username": string }; Returns: undefined
                           },
"unread_notification_count":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"update_list":
{ Args: { "p_collaborative": boolean,"p_description": string,"p_list_id": number,"p_name": string,"p_ranked": boolean }; Returns: undefined
                           },
"username_redirect":
{ Args: { "p_name": string }; Returns: string
                           },
"vote_idea":
{ Args: { "p_idea": number,"p_on": boolean }; Returns: number
                           },
"where_to_watch":
{ Args: { "p_title": number }; Returns: {
              "display_priority": number,"kind": string,"mine": boolean,"provider_id": number,"provider_name": string
            }[]
                           },
"wrapped_today":
{ Args: Record<PropertyKey, never>; Returns: string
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

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
