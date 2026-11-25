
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
            "catalog_lists": {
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
                },"credits": {
                  Row: {
                    "department": string | null,"kind": string,"person_id": number,"role": string,"sort_order": number | null,"title_id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "department"?: string | null,"kind": string,"person_id": number,"role"?: string,"sort_order"?: number | null,"title_id": number
                  }
                  Update: {
                    "department"?: string | null,"kind"?: string,"person_id"?: number,"role"?: string,"sort_order"?: number | null,"title_id"?: number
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
                    "avatar_url": string | null,"bio": string | null,"country_code": string,"created_at": string,"display_name": string | null,"id": string,"is_founding_member": boolean,"is_private": boolean,"updated_at": string,"username": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_url"?: string | null,"bio"?: string | null,"country_code"?: string,"created_at"?: string,"display_name"?: string | null,"id": string,"is_founding_member"?: boolean,"is_private"?: boolean,"updated_at"?: string,"username"?: string | null
                  }
                  Update: {
                    "avatar_url"?: string | null,"bio"?: string | null,"country_code"?: string,"created_at"?: string,"display_name"?: string | null,"id"?: string,"is_founding_member"?: boolean,"is_private"?: boolean,"updated_at"?: string,"username"?: string | null
                  }
                  Relationships: [
                    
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
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "catalog_replace_list":
{ Args: { "list_key": string,"title_ids": (number)[] }; Returns: undefined
                           },
"catalog_slug":
{ Args: { "input": string }; Returns: string
                           },
"catalog_upsert":
{ Args: { "bundle": Json }; Returns: number
                           },
"catalog_upsert_stubs":
{ Args: { "stubs": Json }; Returns: number[]
                           },
"claim_username":
{ Args: { "desired": string }; Returns: {
              "avatar_url": string | null,
"bio": string | null,
"country_code": string,
"created_at": string,
"display_name": string | null,
"id": string,
"is_founding_member": boolean,
"is_private": boolean,
"updated_at": string,
"username": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "profiles"
        isOneToOne: true
        isSetofReturn: false
      } },
"delete_my_account":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"immutable_unaccent":
{ Args: { "": string }; Returns: string
                           },
"search_catalog":
{ Args: { "max_results"?: number,"q": string }; Returns: {
              "id": number,"image_path": string,"kind": string,"media_type": string,"name": string,"score": number,"tmdb_id": number,"year": number
            }[]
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
