// Veritabanı tipleri. Şemadan üretilen tiplerin elle daraltılmış hâlidir (boş olabilen dönüşler, yazmaya kapalı tablolar,
// gizli sütunlar). Şemayla uyumunu `npm run db:types` ve CI denetler (scripts/gen-db-types.mjs).

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      appointments: {
        Row: {
          id: string
          organization_id: string
          property_id: string | null
          customer_id: string
          lead_id: string | null
          scheduled_at: string
          duration_minutes: number
          status: Database["public"]["Enums"]["appointment_status"]
          note: string | null
          assigned_to: string | null
          confirmed_at: string | null
          completed_at: string | null
          cancelled_at: string | null
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          organization_id: string
          property_id?: string | null
          customer_id: string
          lead_id?: string | null
          scheduled_at: string
          duration_minutes?: number
          status?: Database["public"]["Enums"]["appointment_status"]
          note?: string | null
          assigned_to?: string | null
          confirmed_at?: string | null
          completed_at?: string | null
          cancelled_at?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          organization_id?: string
          property_id?: string | null
          customer_id?: string
          lead_id?: string | null
          scheduled_at?: string
          duration_minutes?: number
          status?: Database["public"]["Enums"]["appointment_status"]
          note?: string | null
          assigned_to?: string | null
          confirmed_at?: string | null
          completed_at?: string | null
          cancelled_at?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointments_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          id: number
          organization_id: string | null
          actor_id: string | null
          actor_label: string | null
          action: string
          target_type: string | null
          target_id: string | null
          target_label: string | null
          metadata: Json
          ip_hash: string | null
          created_at: string
        }
        Insert: {
          id?: never
          organization_id?: string | null
          actor_id?: string | null
          actor_label?: string | null
          action: string
          target_type?: string | null
          target_id?: string | null
          target_label?: string | null
          metadata?: Json
          ip_hash?: string | null
          created_at?: string
        }
        Update: {
          id?: never
          organization_id?: string | null
          actor_id?: string | null
          actor_label?: string | null
          action?: string
          target_type?: string | null
          target_id?: string | null
          target_label?: string | null
          metadata?: Json
          ip_hash?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      cities: {
        Row: {
          id: number
          name: string
          slug: string
          latitude: number | null
          longitude: number | null
          created_at: string
          code: string | null
        }
        Insert: {
          id?: number
          name: string
          slug: string
          latitude?: number | null
          longitude?: number | null
          created_at?: string
          code?: string | null
        }
        Update: {
          id?: number
          name?: string
          slug?: string
          latitude?: number | null
          longitude?: number | null
          created_at?: string
          code?: string | null
        }
        Relationships: []
      }
      collection_appointment_requests: {
        Row: {
          id: string
          organization_id: string
          collection_id: string
          property_id: string | null
          contact_key: string
          lead_id: string | null
          event_day: string
          created_at: string
        }
        Insert: {
          id: string
          organization_id: string
          collection_id: string
          property_id?: string | null
          contact_key: string
          lead_id?: string | null
          event_day: string
          created_at?: string
        }
        Update: {
          id?: string
          organization_id?: string
          collection_id?: string
          property_id?: string | null
          contact_key?: string
          lead_id?: string | null
          event_day?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "collection_appointment_requests_collection_id_fkey"
            columns: ["collection_id"]
            isOneToOne: false
            referencedRelation: "collections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collection_appointment_requests_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collection_appointment_requests_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collection_appointment_requests_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      collection_events: {
        Row: {
          id: number
          organization_id: string
          collection_id: string
          property_id: string | null
          kind: string
          visitor_key: string
          event_day: string
          created_at: string
        }
        Insert: {
          id?: never
          organization_id: string
          collection_id: string
          property_id?: string | null
          kind: string
          visitor_key: string
          event_day: string
          created_at?: string
        }
        Update: {
          id?: never
          organization_id?: string
          collection_id?: string
          property_id?: string | null
          kind?: string
          visitor_key?: string
          event_day?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "collection_events_collection_id_fkey"
            columns: ["collection_id"]
            isOneToOne: false
            referencedRelation: "collections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collection_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collection_events_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      collection_feedback: {
        Row: {
          collection_id: string
          property_id: string
          organization_id: string
          reaction: string
          updated_at: string
        }
        Insert: {
          collection_id: string
          property_id: string
          organization_id: string
          reaction: string
          updated_at?: string
        }
        Update: {
          collection_id?: string
          property_id?: string
          organization_id?: string
          reaction?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "collection_feedback_collection_id_fkey"
            columns: ["collection_id"]
            isOneToOne: false
            referencedRelation: "collections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collection_feedback_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collection_feedback_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      collection_items: {
        Row: {
          collection_id: string
          property_id: string
          organization_id: string
          sort_order: number
          note: string | null
          created_at: string
        }
        Insert: {
          collection_id: string
          property_id: string
          organization_id: string
          sort_order?: number
          note?: string | null
          created_at?: string
        }
        Update: {
          collection_id?: string
          property_id?: string
          organization_id?: string
          sort_order?: number
          note?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "collection_items_collection_id_fkey"
            columns: ["collection_id"]
            isOneToOne: false
            referencedRelation: "collections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collection_items_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collection_items_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      collection_rate: {
        Row: {
          bucket: string
          window_start: string
          hits: number
        }
        Insert: {
          bucket: string
          window_start: string
          hits?: number
        }
        Update: {
          bucket?: string
          window_start?: string
          hits?: number
        }
        Relationships: []
      }
      collections: {
        Row: {
          id: string
          organization_id: string
          customer_id: string | null
          title: string
          message: string | null
          token: string | null
          expires_at: string | null
          revoked_at: string | null
          view_count: number
          last_viewed_at: string | null
          created_by: string | null
          created_at: string
          updated_at: string
          token_hash: string | null
          source: string
          legacy_grace_until: string | null
          first_opened_at: string | null
          appt_requests: number
        }
        Insert: {
          id?: string
          organization_id: string
          customer_id?: string | null
          title: string
          message?: string | null
          token?: string | null
          expires_at?: string | null
          revoked_at?: string | null
          view_count?: number
          last_viewed_at?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
          token_hash?: string | null
          source?: string
          legacy_grace_until?: string | null
          first_opened_at?: string | null
          appt_requests?: number
        }
        Update: {
          id?: string
          organization_id?: string
          customer_id?: string | null
          title?: string
          message?: string | null
          token?: string | null
          expires_at?: string | null
          revoked_at?: string | null
          view_count?: number
          last_viewed_at?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
          token_hash?: string | null
          source?: string
          legacy_grace_until?: string | null
          first_opened_at?: string | null
          appt_requests?: number
        }
        Relationships: [
          {
            foreignKeyName: "collections_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collections_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_settings: {
        Row: {
          organization_id: string
          agent_scope: string
          updated_by: string | null
          updated_at: string
        }
        Insert: {
          organization_id: string
          agent_scope?: string
          updated_by?: string | null
          updated_at?: string
        }
        Update: {
          organization_id?: string
          agent_scope?: string
          updated_by?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      customer_contacts: {
        Row: {
          id: string
          organization_id: string
          customer_id: string
          kind: string
          value: string
          value_key: string | null
          label: string | null
          created_by: string | null
          created_at: string
        }
        Insert: {
          id?: string
          organization_id?: string
          customer_id: string
          kind: string
          value: string
          value_key?: never
          label?: string | null
          created_by?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          organization_id?: string
          customer_id?: string
          kind?: string
          value?: string
          value_key?: never
          label?: string | null
          created_by?: string | null
          created_at?: string
        }
        Relationships: []
      }
      customer_tags: {
        Row: {
          id: string
          organization_id: string
          name: string
          created_by: string | null
          created_at: string
        }
        Insert: {
          id?: string
          organization_id: string
          name: string
          created_by?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          organization_id?: string
          name?: string
          created_by?: string | null
          created_at?: string
        }
        Relationships: []
      }
      customer_tag_links: {
        Row: {
          customer_id: string
          tag_id: string
          organization_id: string
          created_at: string
        }
        Insert: {
          customer_id: string
          tag_id: string
          organization_id?: string
          created_at?: string
        }
        Update: {
          customer_id?: string
          tag_id?: string
          organization_id?: string
          created_at?: string
        }
        Relationships: []
      }
      privacy_erasure_ledger: {
        Row: {
          id: number
          organization_id: string
          subject_type: string
          subject_id: string
          action: string
          actor_id: string | null
          created_at: string
        }
        Insert: {
          id?: never
          organization_id: string
          subject_type: string
          subject_id: string
          action: string
          actor_id?: string | null
          created_at?: string
        }
        Update: {
          id?: never
          organization_id?: string
          subject_type?: string
          subject_id?: string
          action?: string
          actor_id?: string | null
          created_at?: string
        }
        Relationships: []
      }
      customers: {
        Row: {
          id: string
          organization_id: string
          full_name: string
          phone: string | null
          phone_key: string | null
          email: string | null
          notes: string | null
          source: Database["public"]["Enums"]["lead_source"]
          kvkk_consent_at: string | null
          created_by: string | null
          created_at: string
          updated_at: string
          deleted_at: string | null
          assigned_to: string | null
          lifecycle_stage: string
          customer_type: string | null
          preferred_contact: string | null
          area: string | null
          archived_at: string | null
          anonymized_at: string | null
          merged_into: string | null
          marketing_consent_at: string | null
        }
        Insert: {
          id?: string
          organization_id: string
          full_name: string
          phone?: string | null
          phone_key?: never
          email?: string | null
          notes?: string | null
          source?: Database["public"]["Enums"]["lead_source"]
          kvkk_consent_at?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
          deleted_at?: string | null
          assigned_to?: string | null
          lifecycle_stage?: string
          customer_type?: string | null
          preferred_contact?: string | null
          area?: string | null
          archived_at?: string | null
          anonymized_at?: string | null
          merged_into?: string | null
          marketing_consent_at?: string | null
        }
        Update: {
          id?: string
          organization_id?: string
          full_name?: string
          phone?: string | null
          phone_key?: never
          email?: string | null
          notes?: string | null
          source?: Database["public"]["Enums"]["lead_source"]
          kvkk_consent_at?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
          deleted_at?: string | null
          assigned_to?: string | null
          lifecycle_stage?: string
          customer_type?: string | null
          preferred_contact?: string | null
          area?: string | null
          archived_at?: string | null
          anonymized_at?: string | null
          merged_into?: string | null
          marketing_consent_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customers_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      design_family_settings: {
        Row: {
          family_id: string
          enabled: boolean
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          family_id: string
          enabled?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          family_id?: string
          enabled?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      districts: {
        Row: {
          id: number
          city_id: number
          name: string
          slug: string
          latitude: number | null
          longitude: number | null
          created_at: string
          code: string | null
        }
        Insert: {
          id?: number
          city_id: number
          name: string
          slug: string
          latitude?: number | null
          longitude?: number | null
          created_at?: string
          code?: string | null
        }
        Update: {
          id?: number
          city_id?: number
          name?: string
          slug?: string
          latitude?: number | null
          longitude?: number | null
          created_at?: string
          code?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "districts_city_id_fkey"
            columns: ["city_id"]
            isOneToOne: false
            referencedRelation: "cities"
            referencedColumns: ["id"]
          },
        ]
      }
      favorites: {
        Row: {
          user_id: string
          property_id: string
          created_at: string
          organization_id: string
        }
        Insert: {
          user_id: string
          property_id: string
          created_at?: string
          organization_id: string
        }
        Update: {
          user_id?: string
          property_id?: string
          created_at?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "favorites_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "favorites_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      features: {
        Row: {
          id: number
          key: string
          label: string
          feature_group: string
          sort_order: number
        }
        Insert: {
          id?: number
          key: string
          label: string
          feature_group: string
          sort_order?: number
        }
        Update: {
          id?: number
          key?: string
          label?: string
          feature_group?: string
          sort_order?: number
        }
        Relationships: []
      }
      lead_activities: {
        Row: {
          id: number
          organization_id: string
          lead_id: string
          kind: Database["public"]["Enums"]["lead_activity_kind"]
          body: string | null
          metadata: Json
          created_by: string | null
          created_at: string
        }
        Insert: {
          id?: never
          organization_id: string
          lead_id: string
          kind: Database["public"]["Enums"]["lead_activity_kind"]
          body?: string | null
          metadata?: Json
          created_by?: string | null
          created_at?: string
        }
        Update: {
          id?: never
          organization_id?: string
          lead_id?: string
          kind?: Database["public"]["Enums"]["lead_activity_kind"]
          body?: string | null
          metadata?: Json
          created_by?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_activities_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_activities_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      tasks: {
        Row: {
          id: string
          organization_id: string
          title: string
          notes: string | null
          due_at: string | null
          all_day: boolean
          remind_at: string | null
          priority: string
          status: string
          status_changed_at: string
          assigned_to: string | null
          customer_id: string | null
          lead_id: string | null
          property_id: string | null
          appointment_id: string | null
          completed_at: string | null
          completed_by: string | null
          request_id: string | null
          version: number
          created_by: string | null
          created_at: string
          updated_at: string
          repeat_rule: string | null
          repeat_until: string | null
          repeat_day: number | null
          repeat_next: string | null
        }
        Insert: {
          id?: string
          organization_id: string
          title: string
          notes?: string | null
          due_at?: string | null
          all_day?: boolean
          remind_at?: string | null
          priority?: string
          status?: string
          status_changed_at?: string
          assigned_to?: string | null
          customer_id?: string | null
          lead_id?: string | null
          property_id?: string | null
          appointment_id?: string | null
          completed_at?: string | null
          completed_by?: string | null
          request_id?: string | null
          version?: number
          created_by?: string | null
          created_at?: string
          updated_at?: string
          repeat_rule?: string | null
          repeat_until?: string | null
          repeat_day?: number | null
          repeat_next?: string | null
        }
        Update: {
          id?: string
          organization_id?: string
          title?: string
          notes?: string | null
          due_at?: string | null
          all_day?: boolean
          remind_at?: string | null
          priority?: string
          status?: string
          status_changed_at?: string
          assigned_to?: string | null
          customer_id?: string | null
          lead_id?: string | null
          property_id?: string | null
          appointment_id?: string | null
          completed_at?: string | null
          completed_by?: string | null
          request_id?: string | null
          version?: number
          created_by?: string | null
          created_at?: string
          updated_at?: string
          repeat_rule?: string | null
          repeat_until?: string | null
          repeat_day?: number | null
          repeat_next?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tasks_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
        ]
      }
      task_events: {
        Row: {
          id: number
          organization_id: string
          task_id: string
          version: number
          action: string
          changes: Json
          changed_by: string | null
          created_at: string
        }
        Insert: {
          id?: never
          organization_id: string
          task_id: string
          version: number
          action: string
          changes?: Json
          changed_by?: string | null
          created_at?: string
        }
        Update: {
          id?: never
          organization_id?: string
          task_id?: string
          version?: number
          action?: string
          changes?: Json
          changed_by?: string | null
          created_at?: string
        }
        Relationships: []
      }
      digest_prefs: {
        Row: { user_id: string; organization_id: string; morning_digest: boolean; updated_at: string }
        Insert: { user_id: string; organization_id: string; morning_digest?: boolean; updated_at?: string }
        Update: { user_id?: string; organization_id?: string; morning_digest?: boolean; updated_at?: string }
        Relationships: []
      }
      match_events: {
        Row: {
          id: string
          organization_id: string
          criteria_id: string
          property_id: string
          state: string
          status: string
          status_by: string | null
          status_at: string | null
          first_matched_at: string
          last_matched_at: string
          stale_at: string | null
          reappeared_at: string | null
          price_at_match: number | null
          currency_at_match: string | null
          version: number
        }
        Insert: { id?: string; organization_id: string; criteria_id: string; property_id: string; state?: string; status?: string; version?: number }
        Update: { state?: string; status?: string; version?: number }
        Relationships: [
          {
            foreignKeyName: "match_events_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_events_criteria_id_fkey"
            columns: ["criteria_id"]
            isOneToOne: false
            referencedRelation: "search_criteria"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          id: number
          organization_id: string
          user_id: string
          kind: string
          entity_id: string
          dedupe_key: string
          actor_id: string | null
          read_at: string | null
          created_at: string
        }
        Insert: {
          id?: never
          organization_id: string
          user_id: string
          kind: string
          entity_id: string
          dedupe_key: string
          actor_id?: string | null
          read_at?: string | null
          created_at?: string
        }
        Update: {
          id?: never
          organization_id?: string
          user_id?: string
          kind?: string
          entity_id?: string
          dedupe_key?: string
          actor_id?: string | null
          read_at?: string | null
          created_at?: string
        }
        Relationships: []
      }
      search_criteria: {
        Row: {
          id: string
          organization_id: string
          customer_id: string
          lead_id: string | null
          title: string | null
          listing_type: Database["public"]["Enums"]["listing_type"]
          category: Database["public"]["Enums"]["property_category"] | null
          property_type_ids: number[] | null
          location_any: boolean
          budget_min: number | null
          budget_max: number | null
          currency: string
          budget_any: boolean
          m2_min: number | null
          m2_max: number | null
          m2_any: boolean
          room_counts: number[] | null
          required_feature_ids: number[]
          preferred_feature_ids: number[]
          priority: string
          valid_until: string | null
          status: string
          status_changed_at: string
          notes: string | null
          source: string
          request_id: string | null
          fingerprint: string | null
          version: number
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          organization_id: string
          customer_id: string
          lead_id?: string | null
          title?: string | null
          listing_type: Database["public"]["Enums"]["listing_type"]
          category?: Database["public"]["Enums"]["property_category"] | null
          property_type_ids?: number[] | null
          location_any?: boolean
          budget_min?: number | null
          budget_max?: number | null
          currency?: string
          budget_any?: boolean
          m2_min?: number | null
          m2_max?: number | null
          m2_any?: boolean
          room_counts?: number[] | null
          required_feature_ids?: number[]
          preferred_feature_ids?: number[]
          priority?: string
          valid_until?: string | null
          status?: string
          status_changed_at?: string
          notes?: string | null
          source?: string
          request_id?: string | null
          fingerprint?: string | null
          version?: number
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          organization_id?: string
          customer_id?: string
          lead_id?: string | null
          title?: string | null
          listing_type?: Database["public"]["Enums"]["listing_type"]
          category?: Database["public"]["Enums"]["property_category"] | null
          property_type_ids?: number[] | null
          location_any?: boolean
          budget_min?: number | null
          budget_max?: number | null
          currency?: string
          budget_any?: boolean
          m2_min?: number | null
          m2_max?: number | null
          m2_any?: boolean
          room_counts?: number[] | null
          required_feature_ids?: number[]
          preferred_feature_ids?: number[]
          priority?: string
          valid_until?: string | null
          status?: string
          status_changed_at?: string
          notes?: string | null
          source?: string
          request_id?: string | null
          fingerprint?: string | null
          version?: number
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      search_criteria_locations: {
        Row: {
          id: number
          criteria_id: string
          organization_id: string
          city_id: number
          district_id: number | null
          neighborhood_id: number | null
        }
        Insert: {
          id?: never
          criteria_id: string
          organization_id: string
          city_id: number
          district_id?: number | null
          neighborhood_id?: number | null
        }
        Update: {
          id?: never
          criteria_id?: string
          organization_id?: string
          city_id?: number
          district_id?: number | null
          neighborhood_id?: number | null
        }
        Relationships: []
      }
      search_criteria_events: {
        Row: {
          id: number
          organization_id: string
          criteria_id: string
          version: number
          action: string
          snapshot: Json
          changed_by: string | null
          created_at: string
        }
        Insert: {
          id?: never
          organization_id: string
          criteria_id: string
          version: number
          action: string
          snapshot: Json
          changed_by?: string | null
          created_at?: string
        }
        Update: {
          id?: never
          organization_id?: string
          criteria_id?: string
          version?: number
          action?: string
          snapshot?: Json
          changed_by?: string | null
          created_at?: string
        }
        Relationships: []
      }
      pipeline_stages: {
        Row: {
          id: string
          organization_id: string
          system_key: string | null
          name: string
          kind: string
          sort_order: number
          archived_at: string | null
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          organization_id: string
          system_key?: string | null
          name: string
          kind?: string
          sort_order?: number
          archived_at?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          organization_id?: string
          system_key?: string | null
          name?: string
          kind?: string
          sort_order?: number
          archived_at?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      lead_stage_events: {
        Row: {
          id: number
          organization_id: string
          lead_id: string
          from_stage_id: string | null
          to_stage_id: string | null
          outcome: string | null
          lost_reason: string | null
          changed_by: string | null
          request_id: string | null
          created_at: string
        }
        Insert: {
          id?: never
          organization_id: string
          lead_id: string
          from_stage_id?: string | null
          to_stage_id?: string | null
          outcome?: string | null
          lost_reason?: string | null
          changed_by?: string | null
          request_id?: string | null
          created_at?: string
        }
        Update: {
          id?: never
          organization_id?: string
          lead_id?: string
          from_stage_id?: string | null
          to_stage_id?: string | null
          outcome?: string | null
          lost_reason?: string | null
          changed_by?: string | null
          request_id?: string | null
          created_at?: string
        }
        Relationships: []
      }
      leads: {
        Row: {
          id: string
          organization_id: string
          customer_id: string
          property_id: string | null
          status: Database["public"]["Enums"]["lead_status"]
          source: Database["public"]["Enums"]["lead_source"]
          intent: Database["public"]["Enums"]["lead_intent"] | null
          message: string | null
          budget_min: number | null
          budget_max: number | null
          currency: Database["public"]["Enums"]["currency_code"]
          desired_location: string | null
          details: Json
          assigned_to: string | null
          next_follow_up_at: string | null
          closed_at: string | null
          ip_hash: string | null
          user_agent: string | null
          created_by: string | null
          created_at: string
          updated_at: string
          deleted_at: string | null
          stage_id: string | null
          stage_changed_at: string | null
          outcome: string | null
          lost_reason: string | null
          lost_note: string | null
          expected_value: number | null
          priority: string
          version: number
        }
        Insert: {
          id?: string
          organization_id: string
          customer_id: string
          property_id?: string | null
          status?: Database["public"]["Enums"]["lead_status"]
          source?: Database["public"]["Enums"]["lead_source"]
          intent?: Database["public"]["Enums"]["lead_intent"] | null
          message?: string | null
          budget_min?: number | null
          budget_max?: number | null
          currency?: Database["public"]["Enums"]["currency_code"]
          desired_location?: string | null
          details?: Json
          assigned_to?: string | null
          next_follow_up_at?: string | null
          closed_at?: string | null
          ip_hash?: string | null
          user_agent?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
          deleted_at?: string | null
          stage_id?: string | null
          stage_changed_at?: string | null
          outcome?: string | null
          lost_reason?: string | null
          lost_note?: string | null
          expected_value?: number | null
          priority?: string
          version?: number
        }
        Update: {
          id?: string
          organization_id?: string
          customer_id?: string
          property_id?: string | null
          status?: Database["public"]["Enums"]["lead_status"]
          source?: Database["public"]["Enums"]["lead_source"]
          intent?: Database["public"]["Enums"]["lead_intent"] | null
          message?: string | null
          budget_min?: number | null
          budget_max?: number | null
          currency?: Database["public"]["Enums"]["currency_code"]
          desired_location?: string | null
          details?: Json
          assigned_to?: string | null
          next_follow_up_at?: string | null
          closed_at?: string | null
          ip_hash?: string | null
          user_agent?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
          deleted_at?: string | null
          stage_id?: string | null
          stage_changed_at?: string | null
          outcome?: string | null
          lost_reason?: string | null
          lost_note?: string | null
          expected_value?: number | null
          priority?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "leads_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      media_assets: {
        Row: {
          id: string
          property_id: string | null
          legacy_path: string | null
          width: number | null
          height: number | null
          blur_data_url: string | null
          alt_text: string | null
          sort_order: number
          is_cover: boolean
          created_at: string
          organization_id: string
          kind: Database["public"]["Enums"]["media_kind"]
          status: Database["public"]["Enums"]["media_status"]
          original_path: string | null
          public_base: string | null
          variant_widths: number[]
          mime_type: string | null
          byte_size: number | null
          variants_byte_size: number
          original_filename: string | null
          error: string | null
          created_by: string | null
          processed_at: string | null
          updated_at: string
        }
        Insert: {
          id?: string
          property_id?: string | null
          legacy_path?: string | null
          width?: number | null
          height?: number | null
          blur_data_url?: string | null
          alt_text?: string | null
          sort_order?: number
          is_cover?: boolean
          created_at?: string
          organization_id: string
          kind?: Database["public"]["Enums"]["media_kind"]
          status?: Database["public"]["Enums"]["media_status"]
          original_path?: string | null
          public_base?: string | null
          variant_widths?: number[]
          mime_type?: string | null
          byte_size?: number | null
          variants_byte_size?: number
          original_filename?: string | null
          error?: string | null
          created_by?: string | null
          processed_at?: string | null
          updated_at?: string
        }
        Update: {
          id?: string
          property_id?: string | null
          legacy_path?: string | null
          width?: number | null
          height?: number | null
          blur_data_url?: string | null
          alt_text?: string | null
          sort_order?: number
          is_cover?: boolean
          created_at?: string
          organization_id?: string
          kind?: Database["public"]["Enums"]["media_kind"]
          status?: Database["public"]["Enums"]["media_status"]
          original_path?: string | null
          public_base?: string | null
          variant_widths?: number[]
          mime_type?: string | null
          byte_size?: number | null
          variants_byte_size?: number
          original_filename?: string | null
          error?: string | null
          created_by?: string | null
          processed_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "media_assets_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "media_assets_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      media_stray_cursor: {
        Row: {
          bucket: string
          last_name: string
          last_pass_at: string | null
          pass_started_at: string
          passes: number
          updated_at: string
        }
        Insert: {
          bucket: string
          last_name?: string
          last_pass_at?: string | null
          pass_started_at?: string
          passes?: number
          updated_at?: string
        }
        Update: {
          bucket?: string
          last_name?: string
          last_pass_at?: string | null
          pass_started_at?: string
          passes?: number
          updated_at?: string
        }
        Relationships: []
      }
      neighborhoods: {
        Row: {
          id: number
          district_id: number
          name: string
          slug: string
          latitude: number | null
          longitude: number | null
          created_at: string
          code: string | null
        }
        Insert: {
          id?: number
          district_id: number
          name: string
          slug: string
          latitude?: number | null
          longitude?: number | null
          created_at?: string
          code?: string | null
        }
        Update: {
          id?: number
          district_id?: number
          name?: string
          slug?: string
          latitude?: number | null
          longitude?: number | null
          created_at?: string
          code?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "neighborhoods_district_id_fkey"
            columns: ["district_id"]
            isOneToOne: false
            referencedRelation: "districts"
            referencedColumns: ["id"]
          },
        ]
      }
      missing_neighborhood_reports: {
        Row: {
          id: string
          organization_id: string
          district_id: number
          name: string
          slug: string
          property_id: string | null
          created_by: string | null
          created_at: string
        }
        Insert: {
          id?: string
          organization_id: string
          district_id: number
          name: string
          slug: string
          property_id?: string | null
          created_by?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          organization_id?: string
          district_id?: number
          name?: string
          slug?: string
          property_id?: string | null
          created_by?: string | null
          created_at?: string
        }
        Relationships: []
      }
      notification_deliveries: {
        Row: {
          id: string
          organization_id: string
          channel: string
          event: string
          lead_id: string | null
          recipients: string[]
          status: string
          provider: string
          provider_message_id: string | null
          error: string | null
          created_at: string
        }
        Insert: {
          id?: string
          organization_id: string
          channel: string
          event: string
          lead_id?: string | null
          recipients?: string[]
          status: string
          provider: string
          provider_message_id?: string | null
          error?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          organization_id?: string
          channel?: string
          event?: string
          lead_id?: string | null
          recipients?: string[]
          status?: string
          provider?: string
          provider_message_id?: string | null
          error?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_deliveries_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_deliveries_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      org_billing_profiles: {
        Row: {
          organization_id: string
          legal_name: string
          tax_kind: string
          tax_number: string
          tax_office: string | null
          city: string | null
          district: string | null
          address_line: string
          billing_email: string
          updated_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          organization_id: string
          legal_name: string
          tax_kind: string
          tax_number: string
          tax_office?: string | null
          city?: string | null
          district?: string | null
          address_line: string
          billing_email: string
        }
        Update: {
          legal_name?: string
          tax_kind?: string
          tax_number?: string
          tax_office?: string | null
          city?: string | null
          district?: string | null
          address_line?: string
          billing_email?: string
        }
        Relationships: [
          {
            foreignKeyName: "org_billing_profiles_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_counters: {
        Row: {
          organization_id: string
          scope: string
          period: number
          value: number
        }
        Insert: {
          organization_id: string
          scope: string
          period: number
          value?: number
        }
        Update: {
          organization_id?: string
          scope?: string
          period?: number
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "organization_counters_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_design_families: {
        Row: {
          organization_id: string
          family_id: string
          granted_by: string | null
          granted_at: string
        }
        Insert: {
          organization_id: string
          family_id: string
          granted_by?: string | null
          granted_at?: string
        }
        Update: {
          organization_id?: string
          family_id?: string
          granted_by?: string | null
          granted_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_design_families_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_setup: {
        Row: {
          organization_id: string
          state: string
          origin: string
          step: number
          selected_family: string | null
          completed_at: string | null
          completed_by: string | null
          reopened_at: string | null
          reopened_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          organization_id: string
          state?: string
          origin?: string
          step?: number
          selected_family?: string | null
          completed_at?: string | null
          completed_by?: string | null
          reopened_at?: string | null
          reopened_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          organization_id?: string
          state?: string
          origin?: string
          step?: number
          selected_family?: string | null
          completed_at?: string | null
          completed_by?: string | null
          reopened_at?: string | null
          reopened_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_setup_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_domains: {
        Row: {
          id: string
          organization_id: string
          hostname: string
          is_primary: boolean
          verified_at: string | null
          status: string
          activated_at: string | null
          verification_expires_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          organization_id: string
          hostname: string
          is_primary?: boolean
          verified_at?: string | null
          status?: string
          activated_at?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          organization_id?: string
          hostname?: string
          is_primary?: boolean
          verified_at?: string | null
          status?: string
          activated_at?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_domains_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_invitations: {
        Row: {
          id: string
          organization_id: string
          user_id: string
          email: string
          role: Database["public"]["Enums"]["org_role"]
          status: string
          expires_at: string
          last_sent_at: string | null
          accepted_at: string | null
          revoked_at: string | null
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: never
        Update: never
        Relationships: [
          {
            foreignKeyName: "organization_invitations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_member_invites: {
        Row: {
          id: string
          organization_id: string
          email: string
          full_name: string
          role: Database["public"]["Enums"]["org_role"]
          status: string
          expires_at: string
          last_sent_at: string | null
          invited_by: string | null
          created_at: string
        }
        Insert: never
        Update: never
        Relationships: [
          {
            foreignKeyName: "organization_member_invites_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_members: {
        Row: {
          organization_id: string
          user_id: string
          role: Database["public"]["Enums"]["org_role"]
          status: Database["public"]["Enums"]["member_status"]
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          organization_id: string
          user_id: string
          role: Database["public"]["Enums"]["org_role"]
          status?: Database["public"]["Enums"]["member_status"]
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          organization_id?: string
          user_id?: string
          role?: Database["public"]["Enums"]["org_role"]
          status?: Database["public"]["Enums"]["member_status"]
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_members_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_notification_settings: {
        Row: {
          organization_id: string
          notify_new_lead: boolean
          emails: string[]
          updated_by: string | null
          updated_at: string
        }
        Insert: {
          organization_id: string
          notify_new_lead?: boolean
          emails?: string[]
          updated_by?: string | null
          updated_at?: string
        }
        Update: {
          organization_id?: string
          notify_new_lead?: boolean
          emails?: string[]
          updated_by?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_notification_settings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_settings: {
        Row: {
          organization_id: string
          display_name: string
          legal_name: string | null
          license_no: string | null
          tagline: string | null
          description: string | null
          service_area: string | null
          logo_url: string | null
          favicon_url: string | null
          primary_color: string
          accent_color: string
          phone: string | null
          whatsapp: string | null
          email: string | null
          address_line: string | null
          address_district: string | null
          address_city: string | null
          postal_code: string | null
          office_latitude: number | null
          office_longitude: number | null
          opening_hours: Json
          working_hours_note: string | null
          instagram_url: string | null
          facebook_url: string | null
          x_url: string | null
          youtube_url: string | null
          linkedin_url: string | null
          tiktok_url: string | null
          seo_title: string | null
          seo_description: string | null
          og_image_url: string | null
          google_site_verification: string | null
          hero_title: string | null
          hero_subtitle: string | null
          hero_image_url: string | null
          default_location_precision: Database["public"]["Enums"]["location_precision"]
          updated_by: string | null
          updated_at: string
          short_name: string | null
          logo_mobile_url: string | null
          maps_url: string | null
        }
        Insert: {
          organization_id: string
          display_name: string
          legal_name?: string | null
          license_no?: string | null
          tagline?: string | null
          description?: string | null
          service_area?: string | null
          logo_url?: string | null
          favicon_url?: string | null
          primary_color?: string
          accent_color?: string
          phone?: string | null
          whatsapp?: string | null
          email?: string | null
          address_line?: string | null
          address_district?: string | null
          address_city?: string | null
          postal_code?: string | null
          office_latitude?: number | null
          office_longitude?: number | null
          opening_hours?: Json
          working_hours_note?: string | null
          instagram_url?: string | null
          facebook_url?: string | null
          x_url?: string | null
          youtube_url?: string | null
          linkedin_url?: string | null
          tiktok_url?: string | null
          seo_title?: string | null
          seo_description?: string | null
          og_image_url?: string | null
          google_site_verification?: string | null
          hero_title?: string | null
          hero_subtitle?: string | null
          hero_image_url?: string | null
          default_location_precision?: Database["public"]["Enums"]["location_precision"]
          updated_by?: string | null
          updated_at?: string
          short_name?: string | null
          logo_mobile_url?: string | null
          maps_url?: string | null
        }
        Update: {
          organization_id?: string
          display_name?: string
          legal_name?: string | null
          license_no?: string | null
          tagline?: string | null
          description?: string | null
          service_area?: string | null
          logo_url?: string | null
          favicon_url?: string | null
          primary_color?: string
          accent_color?: string
          phone?: string | null
          whatsapp?: string | null
          email?: string | null
          address_line?: string | null
          address_district?: string | null
          address_city?: string | null
          postal_code?: string | null
          office_latitude?: number | null
          office_longitude?: number | null
          opening_hours?: Json
          working_hours_note?: string | null
          instagram_url?: string | null
          facebook_url?: string | null
          x_url?: string | null
          youtube_url?: string | null
          linkedin_url?: string | null
          tiktok_url?: string | null
          seo_title?: string | null
          seo_description?: string | null
          og_image_url?: string | null
          google_site_verification?: string | null
          hero_title?: string | null
          hero_subtitle?: string | null
          hero_image_url?: string | null
          default_location_precision?: Database["public"]["Enums"]["location_precision"]
          updated_by?: string | null
          updated_at?: string
          short_name?: string | null
          logo_mobile_url?: string | null
          maps_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "organization_settings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          id: string
          slug: string
          name: string
          reference_prefix: string
          status: Database["public"]["Enums"]["org_status"]
          is_default: boolean
          created_at: string
          updated_at: string
          require_admin_mfa: boolean
        }
        Insert: {
          id?: string
          slug: string
          name: string
          reference_prefix: string
          status?: Database["public"]["Enums"]["org_status"]
          is_default?: boolean
          created_at?: string
          updated_at?: string
          require_admin_mfa?: boolean
        }
        Update: {
          id?: string
          slug?: string
          name?: string
          reference_prefix?: string
          status?: Database["public"]["Enums"]["org_status"]
          is_default?: boolean
          created_at?: string
          updated_at?: string
          require_admin_mfa?: boolean
        }
        Relationships: []
      }
      pages: {
        Row: {
          id: string
          organization_id: string
          key: string
          title: string
          body: string
          seo_title: string | null
          seo_description: string | null
          updated_by: string | null
          created_at: string
          updated_at: string
          legal_reviewed: boolean
        }
        Insert: {
          id?: string
          organization_id: string
          key: string
          title: string
          body: string
          seo_title?: string | null
          seo_description?: string | null
          updated_by?: string | null
          created_at?: string
          updated_at?: string
          legal_reviewed?: boolean
        }
        Update: {
          id?: string
          organization_id?: string
          key?: string
          title?: string
          body?: string
          seo_title?: string | null
          seo_description?: string | null
          updated_by?: string | null
          created_at?: string
          updated_at?: string
          legal_reviewed?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "pages_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_unmatched_events: {
        Row: {
          id: string
          provider: string
          provider_event_id: string
          kind: Database["public"]["Enums"]["payment_event_kind"]
          occurred_at: string
          payload_sha256: string | null
          subscription_ref_sha256: string
          attempts: number
          first_seen_at: string
          last_seen_at: string
          resolved_at: string | null
        }
        Insert: never
        Update: never
        Relationships: []
      }
      org_feature_grants: {
        Row: {
          organization_id: string
          feature_key: string
          enabled: boolean
          reason: string
          granted_by: string | null
          granted_at: string
          expires_at: string | null
        }
        Insert: never
        Update: never
        Relationships: []
      }
      plan_features: {
        Row: {
          plan_id: string
          feature_key: string
          created_at: string
        }
        Insert: never
        Update: never
        Relationships: []
      }
      plans: {
        Row: {
          id: string
          name: string
          description: string | null
          max_users: number | null
          max_properties: number | null
          max_storage_mb: number | null
          crm_enabled: boolean
          analytics_enabled: boolean
          pdf_enabled: boolean
          custom_domain_enabled: boolean
          price_monthly: number | null
          currency: Database["public"]["Enums"]["currency_code"]
          is_public: boolean
          sort_order: number
          created_at: string
          updated_at: string
        }
        Insert: {
          id: string
          name: string
          description?: string | null
          max_users?: number | null
          max_properties?: number | null
          max_storage_mb?: number | null
          crm_enabled?: boolean
          analytics_enabled?: boolean
          pdf_enabled?: boolean
          custom_domain_enabled?: boolean
          price_monthly?: number | null
          currency?: Database["public"]["Enums"]["currency_code"]
          is_public?: boolean
          sort_order?: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          name?: string
          description?: string | null
          max_users?: number | null
          max_properties?: number | null
          max_storage_mb?: number | null
          crm_enabled?: boolean
          analytics_enabled?: boolean
          pdf_enabled?: boolean
          custom_domain_enabled?: boolean
          price_monthly?: number | null
          currency?: Database["public"]["Enums"]["currency_code"]
          is_public?: boolean
          sort_order?: number
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      platform_leads: {
        Row: {
          id: string
          created_at: string
          kind: string
          full_name: string
          email: string | null
          phone: string | null
          company: string | null
          city: string | null
          message: string | null
          kvkk_consent: boolean
          status: string
          note: string | null
          handled_by: string | null
          handled_at: string | null
          ip_hash: string | null
          user_agent: string | null
        }
        Insert: {
          id?: string
          created_at?: string
          kind?: string
          full_name: string
          email?: string | null
          phone?: string | null
          company?: string | null
          city?: string | null
          message?: string | null
          kvkk_consent: boolean
          status?: string
          note?: string | null
          handled_by?: string | null
          handled_at?: string | null
          ip_hash?: string | null
          user_agent?: string | null
        }
        Update: {
          id?: string
          created_at?: string
          kind?: string
          full_name?: string
          email?: string | null
          phone?: string | null
          company?: string | null
          city?: string | null
          message?: string | null
          kvkk_consent?: boolean
          status?: string
          note?: string | null
          handled_by?: string | null
          handled_at?: string | null
          ip_hash?: string | null
          user_agent?: string | null
        }
        Relationships: []
      }
      platform_org_notes: {
        Row: {
          id: string
          organization_id: string
          author_id: string | null
          body: string
          created_at: string
        }
        Insert: {
          id?: string
          organization_id: string
          author_id?: string | null
          body: string
          created_at?: string
        }
        Update: never
        Relationships: []
      }
      platform_settings: {
        Row: {
          id: boolean
          company_name: string
          tagline: string | null
          contact_email: string | null
          contact_phone: string | null
          whatsapp: string | null
          address: string | null
          city: string | null
          website_url: string | null
          linkedin_url: string | null
          instagram_url: string | null
          x_url: string | null
          youtube_url: string | null
          seo_title: string | null
          seo_description: string | null
          indexable: boolean
          accept_online_payments: boolean
          lead_notify_emails: string[]
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: boolean
          company_name?: string
          tagline?: string | null
          contact_email?: string | null
          contact_phone?: string | null
          whatsapp?: string | null
          address?: string | null
          city?: string | null
          website_url?: string | null
          linkedin_url?: string | null
          instagram_url?: string | null
          x_url?: string | null
          youtube_url?: string | null
          seo_title?: string | null
          seo_description?: string | null
          indexable?: boolean
          accept_online_payments?: boolean
          lead_notify_emails?: string[]
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: boolean
          company_name?: string
          tagline?: string | null
          contact_email?: string | null
          contact_phone?: string | null
          whatsapp?: string | null
          address?: string | null
          city?: string | null
          website_url?: string | null
          linkedin_url?: string | null
          instagram_url?: string | null
          x_url?: string | null
          youtube_url?: string | null
          seo_title?: string | null
          seo_description?: string | null
          indexable?: boolean
          accept_online_payments?: boolean
          lead_notify_emails?: string[]
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      posts: {
        Row: {
          id: string
          organization_id: string
          slug: string
          title: string
          excerpt: string | null
          body: string
          cover_media_id: string | null
          status: Database["public"]["Enums"]["content_status"]
          published_at: string | null
          seo_title: string | null
          seo_description: string | null
          author_id: string | null
          created_at: string
          updated_at: string
          deleted_at: string | null
        }
        Insert: {
          id?: string
          organization_id: string
          slug: string
          title: string
          excerpt?: string | null
          body?: string
          cover_media_id?: string | null
          status?: Database["public"]["Enums"]["content_status"]
          published_at?: string | null
          seo_title?: string | null
          seo_description?: string | null
          author_id?: string | null
          created_at?: string
          updated_at?: string
          deleted_at?: string | null
        }
        Update: {
          id?: string
          organization_id?: string
          slug?: string
          title?: string
          excerpt?: string | null
          body?: string
          cover_media_id?: string | null
          status?: Database["public"]["Enums"]["content_status"]
          published_at?: string | null
          seo_title?: string | null
          seo_description?: string | null
          author_id?: string | null
          created_at?: string
          updated_at?: string
          deleted_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "posts_cover_media_id_fkey"
            columns: ["cover_media_id"]
            isOneToOne: false
            referencedRelation: "media_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          id: string
          full_name: string | null
          phone: string | null
          created_at: string
          updated_at: string
          is_super_admin: boolean
          password_change_required: boolean
        }
        Insert: {
          id: string
          full_name?: string | null
          phone?: string | null
          created_at?: string
          updated_at?: string
          is_super_admin?: boolean
          password_change_required?: boolean
        }
        Update: {
          id?: string
          full_name?: string | null
          phone?: string | null
          created_at?: string
          updated_at?: string
          is_super_admin?: boolean
          password_change_required?: boolean
        }
        Relationships: []
      }
      properties: {
        Row: {
          id: string
          slug: string
          title: string
          description: string | null
          listing_type: Database["public"]["Enums"]["listing_type"]
          property_type_id: number
          category: Database["public"]["Enums"]["property_category"]
          status: Database["public"]["Enums"]["listing_status"]
          is_featured: boolean
          is_demo: boolean
          price: number | null
          currency: Database["public"]["Enums"]["currency_code"]
          price_negotiable: boolean
          dues: number | null
          deposit: number | null
          city_id: number | null
          district_id: number | null
          neighborhood_id: number | null
          public_latitude: number | null
          public_longitude: number | null
          location_precision: Database["public"]["Enums"]["location_precision"]
          gross_m2: number | null
          net_m2: number | null
          room_count: number | null
          living_room_count: number | null
          rooms_label: string | null
          building_age: number | null
          floor: string | null
          total_floors: number | null
          bathroom_count: number | null
          balcony_count: number | null
          heating: string | null
          has_elevator: boolean | null
          parking: string | null
          is_furnished: boolean | null
          in_complex: boolean | null
          complex_name: string | null
          has_air_conditioning: boolean | null
          credit_eligible: boolean | null
          deed_status: string | null
          usage_status: string | null
          facades: string[]
          views: string[]
          swap_available: boolean | null
          zoning_status: string | null
          block_no: string | null
          parcel_no: string | null
          floor_area_ratio: number | null
          height_limit: string | null
          seo_description: string | null
          published_at: string | null
          created_by: string | null
          created_at: string
          updated_at: string
          organization_id: string
          reference_no: string
          deleted_at: string | null
          deleted_by: string | null
          updated_by: string | null
          status_changed_at: string | null
          show_on_homepage: boolean
          investment_suitable: boolean | null
          seo_title: string | null
          price_previous: number | null
          price_changed_at: string | null
          price_dropped_at: string | null
          price_previous_currency: Database['public']['Enums']['currency_code'] | null
          closed_on: string | null
          energy_class: string | null
          occupancy_permit: string | null
          has_encumbrance: boolean | null
          toilet_count: number | null
          share_status: string | null
          share_numerator: number | null
          share_denominator: number | null
          crop_info: string | null
          transit_distance_m: number | null
          video_ref: string | null
          tour_ref: string | null
          floor_position: string | null
          og_media_id: string | null
          dues_currency: Database['public']['Enums']['currency_code']
          deposit_currency: Database['public']['Enums']['currency_code']
        }
        Insert: {
          id?: string
          slug: string
          title: string
          description?: string | null
          listing_type: Database["public"]["Enums"]["listing_type"]
          property_type_id: number
          category: Database["public"]["Enums"]["property_category"]
          status?: Database["public"]["Enums"]["listing_status"]
          is_featured?: boolean
          is_demo?: boolean
          price?: number | null
          currency?: Database["public"]["Enums"]["currency_code"]
          price_negotiable?: boolean
          dues?: number | null
          deposit?: number | null
          city_id?: number | null
          district_id?: number | null
          neighborhood_id?: number | null
          public_latitude?: number | null
          public_longitude?: number | null
          location_precision?: Database["public"]["Enums"]["location_precision"]
          gross_m2?: number | null
          net_m2?: number | null
          room_count?: number | null
          living_room_count?: number | null
          rooms_label?: never
          building_age?: number | null
          floor?: string | null
          total_floors?: number | null
          bathroom_count?: number | null
          balcony_count?: number | null
          heating?: string | null
          has_elevator?: boolean | null
          parking?: string | null
          is_furnished?: boolean | null
          in_complex?: boolean | null
          complex_name?: string | null
          has_air_conditioning?: boolean | null
          credit_eligible?: boolean | null
          deed_status?: string | null
          usage_status?: string | null
          facades?: string[]
          views?: string[]
          swap_available?: boolean | null
          zoning_status?: string | null
          block_no?: string | null
          parcel_no?: string | null
          floor_area_ratio?: number | null
          height_limit?: string | null
          seo_description?: string | null
          published_at?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
          organization_id: string
          reference_no: string
          deleted_at?: string | null
          deleted_by?: string | null
          updated_by?: string | null
          status_changed_at?: string | null
          show_on_homepage?: boolean
          investment_suitable?: boolean | null
          seo_title?: string | null
          price_previous?: number | null
          price_changed_at?: string | null
          price_dropped_at?: string | null
          price_previous_currency?: Database['public']['Enums']['currency_code'] | null
          closed_on?: string | null
          energy_class?: string | null
          occupancy_permit?: string | null
          has_encumbrance?: boolean | null
          toilet_count?: number | null
          share_status?: string | null
          share_numerator?: number | null
          share_denominator?: number | null
          crop_info?: string | null
          transit_distance_m?: number | null
          video_ref?: string | null
          tour_ref?: string | null
          floor_position?: never
          og_media_id?: string | null
          dues_currency?: Database['public']['Enums']['currency_code']
          deposit_currency?: Database['public']['Enums']['currency_code']
        }
        Update: {
          id?: string
          slug?: string
          title?: string
          description?: string | null
          listing_type?: Database["public"]["Enums"]["listing_type"]
          property_type_id?: number
          category?: Database["public"]["Enums"]["property_category"]
          status?: Database["public"]["Enums"]["listing_status"]
          is_featured?: boolean
          is_demo?: boolean
          price?: number | null
          currency?: Database["public"]["Enums"]["currency_code"]
          price_negotiable?: boolean
          dues?: number | null
          deposit?: number | null
          city_id?: number | null
          district_id?: number | null
          neighborhood_id?: number | null
          public_latitude?: number | null
          public_longitude?: number | null
          location_precision?: Database["public"]["Enums"]["location_precision"]
          gross_m2?: number | null
          net_m2?: number | null
          room_count?: number | null
          living_room_count?: number | null
          rooms_label?: never
          building_age?: number | null
          floor?: string | null
          total_floors?: number | null
          bathroom_count?: number | null
          balcony_count?: number | null
          heating?: string | null
          has_elevator?: boolean | null
          parking?: string | null
          is_furnished?: boolean | null
          in_complex?: boolean | null
          complex_name?: string | null
          has_air_conditioning?: boolean | null
          credit_eligible?: boolean | null
          deed_status?: string | null
          usage_status?: string | null
          facades?: string[]
          views?: string[]
          swap_available?: boolean | null
          zoning_status?: string | null
          block_no?: string | null
          parcel_no?: string | null
          floor_area_ratio?: number | null
          height_limit?: string | null
          seo_description?: string | null
          published_at?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
          organization_id?: string
          reference_no?: string
          deleted_at?: string | null
          deleted_by?: string | null
          updated_by?: string | null
          status_changed_at?: string | null
          show_on_homepage?: boolean
          investment_suitable?: boolean | null
          seo_title?: string | null
          price_previous?: number | null
          price_changed_at?: string | null
          price_dropped_at?: string | null
          price_previous_currency?: Database['public']['Enums']['currency_code'] | null
          closed_on?: string | null
          energy_class?: string | null
          occupancy_permit?: string | null
          has_encumbrance?: boolean | null
          toilet_count?: number | null
          share_status?: string | null
          share_numerator?: number | null
          share_denominator?: number | null
          crop_info?: string | null
          transit_distance_m?: number | null
          video_ref?: string | null
          tour_ref?: string | null
          floor_position?: never
          og_media_id?: string | null
          dues_currency?: Database['public']['Enums']['currency_code']
          deposit_currency?: Database['public']['Enums']['currency_code']
        }
        Relationships: [
          {
            foreignKeyName: "properties_city_id_fkey"
            columns: ["city_id"]
            isOneToOne: false
            referencedRelation: "cities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "properties_district_id_fkey"
            columns: ["district_id"]
            isOneToOne: false
            referencedRelation: "districts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "properties_neighborhood_id_fkey"
            columns: ["neighborhood_id"]
            isOneToOne: false
            referencedRelation: "neighborhoods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "properties_og_media_id_fkey"
            columns: ["og_media_id"]
            isOneToOne: false
            referencedRelation: "media_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "properties_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "properties_property_type_id_fkey"
            columns: ["property_type_id"]
            isOneToOne: false
            referencedRelation: "property_types"
            referencedColumns: ["id"]
          },
        ]
      }
      property_events: {
        Row: {
          id: number
          property_id: string
          event_type: Database["public"]["Enums"]["property_event_type"]
          session_hash: string | null
          created_at: string
          organization_id: string
        }
        Insert: {
          id?: never
          property_id: string
          event_type: Database["public"]["Enums"]["property_event_type"]
          session_hash?: string | null
          created_at?: string
          organization_id: string
        }
        Update: {
          id?: never
          property_id?: string
          event_type?: Database["public"]["Enums"]["property_event_type"]
          session_hash?: string | null
          created_at?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "property_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "property_events_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      property_features: {
        Row: {
          property_id: string
          feature_id: number
          organization_id: string
        }
        Insert: {
          property_id: string
          feature_id: number
          organization_id: string
        }
        Update: {
          property_id?: string
          feature_id?: number
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "property_features_feature_id_fkey"
            columns: ["feature_id"]
            isOneToOne: false
            referencedRelation: "features"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "property_features_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "property_features_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      property_locations: {
        Row: {
          property_id: string
          address: string | null
          latitude: number | null
          longitude: number | null
          precision: Database["public"]["Enums"]["location_precision"]
          updated_at: string
          organization_id: string
        }
        Insert: {
          property_id: string
          address?: string | null
          latitude?: number | null
          longitude?: number | null
          precision?: Database["public"]["Enums"]["location_precision"]
          updated_at?: string
          organization_id: string
        }
        Update: {
          property_id?: string
          address?: string | null
          latitude?: number | null
          longitude?: number | null
          precision?: Database["public"]["Enums"]["location_precision"]
          updated_at?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "property_locations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "property_locations_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: true
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      property_parcels: {
        Row: {
          property_id: string
          organization_id: string
          block_no: string | null
          parcel_no: string | null
          updated_at: string
        }
        Insert: {
          property_id: string
          organization_id: string
          block_no?: string | null
          parcel_no?: string | null
          updated_at?: string
        }
        Update: {
          property_id?: string
          organization_id?: string
          block_no?: string | null
          parcel_no?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "property_parcels_property_fkey"
            columns: ["property_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      property_price_history: {
        Row: {
          id: number
          organization_id: string
          property_id: string
          old_price: number | null
          new_price: number
          currency: Database["public"]["Enums"]["currency_code"]
          changed_by: string | null
          changed_at: string
        }
        Insert: {
          id?: never
          organization_id: string
          property_id: string
          old_price?: number | null
          new_price: number
          currency: Database["public"]["Enums"]["currency_code"]
          changed_by?: string | null
          changed_at?: string
        }
        Update: {
          id?: never
          organization_id?: string
          property_id?: string
          old_price?: number | null
          new_price?: number
          currency?: Database["public"]["Enums"]["currency_code"]
          changed_by?: string | null
          changed_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "property_price_history_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "property_price_history_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      property_stats: {
        Row: {
          property_id: string
          view_count: number
          phone_click_count: number
          whatsapp_click_count: number
          contact_form_count: number
          favorite_count: number
          share_count: number
          organization_id: string
        }
        Insert: {
          property_id: string
          view_count?: number
          phone_click_count?: number
          whatsapp_click_count?: number
          contact_form_count?: number
          favorite_count?: number
          share_count?: number
          organization_id: string
        }
        Update: {
          property_id?: string
          view_count?: number
          phone_click_count?: number
          whatsapp_click_count?: number
          contact_form_count?: number
          favorite_count?: number
          share_count?: number
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "property_stats_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "property_stats_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: true
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      property_types: {
        Row: {
          id: number
          category: Database["public"]["Enums"]["property_category"]
          name: string
          slug: string
          sort_order: number
        }
        Insert: {
          id?: number
          category: Database["public"]["Enums"]["property_category"]
          name: string
          slug: string
          sort_order?: number
        }
        Update: {
          id?: number
          category?: Database["public"]["Enums"]["property_category"]
          name?: string
          slug?: string
          sort_order?: number
        }
        Relationships: []
      }
      redirects: {
        Row: {
          id: number
          from_path: string
          to_path: string
          status_code: number
          created_at: string
          organization_id: string
        }
        Insert: {
          id?: never
          from_path: string
          to_path: string
          status_code?: number
          created_at?: string
          organization_id: string
        }
        Update: {
          id?: never
          from_path?: string
          to_path?: string
          status_code?: number
          created_at?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "redirects_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      region_pages: {
        Row: {
          id: string
          organization_id: string
          slug: string
          name: string
          city_id: number
          district_id: number | null
          neighborhood_id: number | null
          intro: string | null
          body: string
          faqs: Json
          seo_title: string | null
          seo_description: string | null
          status: Database["public"]["Enums"]["content_status"]
          sort_order: number
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          organization_id: string
          slug: string
          name: string
          city_id: number
          district_id?: number | null
          neighborhood_id?: number | null
          intro?: string | null
          body?: string
          faqs?: Json
          seo_title?: string | null
          seo_description?: string | null
          status?: Database["public"]["Enums"]["content_status"]
          sort_order?: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          organization_id?: string
          slug?: string
          name?: string
          city_id?: number
          district_id?: number | null
          neighborhood_id?: number | null
          intro?: string | null
          body?: string
          faqs?: Json
          seo_title?: string | null
          seo_description?: string | null
          status?: Database["public"]["Enums"]["content_status"]
          sort_order?: number
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "region_pages_city_id_fkey"
            columns: ["city_id"]
            isOneToOne: false
            referencedRelation: "cities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "region_pages_district_id_fkey"
            columns: ["district_id"]
            isOneToOne: false
            referencedRelation: "districts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "region_pages_neighborhood_id_fkey"
            columns: ["neighborhood_id"]
            isOneToOne: false
            referencedRelation: "neighborhoods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "region_pages_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      role_permissions: {
        Row: {
          role: Database["public"]["Enums"]["org_role"]
          permission: string
        }
        Insert: {
          role: Database["public"]["Enums"]["org_role"]
          permission: string
        }
        Update: {
          role?: Database["public"]["Enums"]["org_role"]
          permission?: string
        }
        Relationships: []
      }
      site_config_revisions: {
        Row: {
          id: string
          organization_id: string
          version: number
          config: Json
          note: string | null
          created_by: string | null
          created_at: string
        }
        Insert: {
          id?: string
          organization_id: string
          version: number
          config: Json
          note?: string | null
          created_by?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          organization_id?: string
          version?: number
          config?: Json
          note?: string | null
          created_by?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "site_config_revisions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      site_configs: {
        Row: {
          organization_id: string
          draft: Json
          published: Json
          published_version: number
          has_unpublished_changes: boolean
          site_status: string
          maintenance_message: string | null
          feature_overrides: Json
          draft_updated_at: string | null
          draft_updated_by: string | null
          published_at: string | null
          published_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          organization_id: string
          draft?: Json
          published?: Json
          published_version?: number
          has_unpublished_changes?: boolean
          site_status?: string
          maintenance_message?: string | null
          feature_overrides?: Json
          draft_updated_at?: string | null
          draft_updated_by?: string | null
          published_at?: string | null
          published_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          organization_id?: string
          draft?: Json
          published?: Json
          published_version?: number
          has_unpublished_changes?: boolean
          site_status?: string
          maintenance_message?: string | null
          feature_overrides?: Json
          draft_updated_at?: string | null
          draft_updated_by?: string | null
          published_at?: string | null
          published_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "site_configs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_platform_actors: {
        Row: { audit_id: number; actor_id: string | null; actor_label: string | null }
        Insert: never
        Update: never
        Relationships: []
      }
      subscription_payment_events: {
        Row: {
          id: string
          organization_id: string
          subscription_id: string | null
          provider: string
          provider_event_id: string
          status: string
          kind: Database["public"]["Enums"]["payment_event_kind"] | null
          occurred_at: string | null
          period_end: string | null
          amount: number | null
          currency: Database["public"]["Enums"]["currency_code"] | null
          payload_sha256: string | null
          extension_type?: string | null
          paid_on?: string | null
          document_no?: string | null
          applied: boolean
          created_by: string | null
          created_at: string
        }
        Insert: never
        Update: never
        Relationships: [
          {
            foreignKeyName: "subscription_payment_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      subscriptions: {
        Row: {
          id: string
          organization_id: string
          plan_id: string
          status: Database["public"]["Enums"]["subscription_status"]
          started_at: string
          trial_ends_at: string | null
          renewal_at: string | null
          cancelled_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          organization_id: string
          plan_id: string
          status?: Database["public"]["Enums"]["subscription_status"]
          started_at?: string
          trial_ends_at?: string | null
          renewal_at?: string | null
          cancelled_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          organization_id?: string
          plan_id?: string
          status?: Database["public"]["Enums"]["subscription_status"]
          started_at?: string
          trial_ends_at?: string | null
          renewal_at?: string | null
          cancelled_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscriptions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscriptions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      crm_save_task: {
        Args: { p_id: string | null; p_version: number | null; p_request: string | null; p_data: Json }
        Returns: Json
      }
      crm_set_task_status: {
        Args: { p_id: string; p_version: number; p_status: string }
        Returns: Json
      }
      crm_mark_notifications_read: {
        Args: { p_ids: number[] | null }
        Returns: number
      }
      crm_set_morning_digest: {
        Args: { p_org: string; p_enabled: boolean }
        Returns: boolean
      }
      crm_analytics: {
        Args: { p_org: string; p_from: string; p_to: string; p_as_of: string; p_scope?: string }
        Returns: Json
      }
      crm_analytics_agents: {
        Args: { p_org: string; p_from: string; p_to: string; p_as_of: string }
        Returns: Json
      }
      crm_radar: {
        Args: { p_org: string; p_filters?: Json }
        Returns: Json
      }
      crm_radar_trend: {
        Args: { p_org: string; p_from: string; p_to: string; p_as_of: string; p_filters?: Json }
        Returns: Json
      }
      crm_radar_gap: {
        Args: { p_org: string; p_filters?: Json }
        Returns: Json
      }
      crm_radar_customers: {
        Args: { p_org: string; p_filters: Json; p_cell?: string; p_from?: string; p_to?: string; p_limit?: number; p_offset?: number }
        Returns: Json
      }
      digest_claim: {
        Args: { p_now?: string; p_limit?: number }
        Returns: { run_id: number; user_id: string; organization_id: string; local_date: string; attempt: number }[]
      }
      digest_compose: {
        Args: { p_run: number }
        Returns: Json
      }
      digest_finish: {
        Args: { p_run: number; p_status: string; p_error?: string | null; p_counts?: Json | null }
        Returns: boolean
      }
      digest_eligible: {
        Args: { p_user: string; p_org: string }
        Returns: boolean
      }
      crm_sync_my_notifications: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      crm_local_date: {
        Args: { p_at: string }
        Returns: string
      }
      crm_save_criteria: {
        Args: { p_id: string | null; p_customer: string | null; p_lead: string | null; p_version: number | null; p_request: string | null; p_data: Json }
        Returns: Json
      }
      crm_set_criteria_status: {
        Args: { p_id: string; p_version: number; p_status: string }
        Returns: Json
      }
      present_feedback: {
        Args: {
          p_token: string
          p_visitor: string
          p_property: string
          p_reaction: string
        }
        Returns: Json
      }
      present_get: {
        Args: {
          p_token: string
          p_visitor: string
        }
        Returns: Json
      }
      present_purge: {
        Args: {
          p_days?: number
        }
        Returns: Json
      }
      present_request_appointment: {
        Args: {
          p_token: string
          p_visitor: string
          p_request: string
          p_property: string
          p_full_name: string
          p_phone: string
          p_email: string
          p_message: string
          p_appointment_at: string
          p_kvkk_consent: boolean
          p_contact: string
          p_ip_hash: string
          p_user_agent: string
        }
        Returns: Json
      }
      present_seen: {
        Args: {
          p_token: string
          p_visitor: string
        }
        Returns: Json
      }
      present_view: {
        Args: {
          p_token: string
          p_visitor: string
          p_property: string
        }
        Returns: Json
      }
      submit_search_request: {
        Args: {
          p_org: string
          p_full_name: string
          p_phone: string
          p_email: string
          p_message: string
          p_criteria: Json
          p_kvkk_consent: boolean
          p_marketing_consent: boolean
          p_request: string
          p_ip_hash: string
          p_user_agent: string
        }
        Returns: Json
      }
      crm_move_lead: {
        Args: { p_lead: string; p_stage: string; p_version: number; p_request?: string | null; p_lost_reason?: string | null; p_lost_note?: string | null }
        Returns: Json
      }
      crm_reorder_stages: {
        Args: { p_org: string; p_ids: string[] }
        Returns: undefined
      }
      crm_pipeline_summary: {
        Args: { p_org: string; p_mine?: boolean }
        Returns: Json
      }
      crm_customer_timeline: {
        Args: { p_customer: string; p_limit?: number }
        Returns: {
          at: string
          kind: string
          lead_id: string | null
          ref_id: string
          title: string
          detail: Json
        }[]
      }
      crm_agent_scope: {
        Args: { p_org: string }
        Returns: string
      }
      crm_claim_lead: {
        Args: { p_lead: string }
        Returns: Json
      }
      crm_transfer_ownership: {
        Args: { p_org: string; p_from: string; p_to: string | null; p_include_closed?: boolean }
        Returns: Json
      }
      crm_merge_customers: {
        Args: { p_keep: string; p_merge: string }
        Returns: Json
      }
      crm_customer_duplicates: {
        Args: { p_customer: string }
        Returns: {
          id: string
          full_name: string
          reason: string
          created_at: string
        }[]
      }
      crm_anonymize_customer: {
        Args: { p_customer: string }
        Returns: Json
      }
      crm_purge_customer: {
        Args: { p_customer: string; p_confirm: string }
        Returns: Json
      }
      crm_customer_export: {
        Args: { p_customer: string }
        Returns: Json
      }
      crm_match_for_criteria: {
        Args: { p_criteria: string; p_include_near?: boolean }
        Returns: Json
      }
      crm_match_for_property: {
        Args: { p_property: string; p_include_near?: boolean }
        Returns: Json
      }
      crm_match_inbox: {
        Args: { p_tab?: string; p_limit?: number }
        Returns: Json
      }
      crm_match_new_count: {
        Args: never
        Returns: number
      }
      crm_match_mark: {
        Args: { p_criteria: string; p_property: string; p_status: string; p_expected_version: number | null }
        Returns: Json
      }
      crm_assign_customer: {
        Args: { p_customer: string; p_expected: string | null; p_assignee: string | null }
        Returns: Json
      }
      active_org_ids: {
        Args: never
        Returns: string[]
      }
      assert_super_admin: {
        Args: never
        Returns: undefined
      }
      auth_password_reset_allowed: {
        Args: {
          p_email_hash: string
          p_ip_hash?: string
        }
        Returns: boolean
      }
      audit_actor_label: {
        Args: {
          p_user: string
        }
        Returns: string
      }
      audit_changed_fields: {
        Args: {
          p_old: Json
          p_new: Json
        }
        Returns: string[]
      }
      bulk_property_action: {
        Args: {
          p_ids: string[]
          p_action: string
        }
        Returns: Json
      }
      clear_password_change_required: {
        Args: never
        Returns: undefined
      }
      get_public_collection: {
        Args: {
          p_token: string
        }
        Returns: Json
      }
      has_org_permission: {
        Args: {
          p_org: string
          p_permission: string
        }
        Returns: boolean
      }
      is_super_admin: {
        Args: never
        Returns: boolean
      }
      list_org_members: {
        Args: {
          p_org: string
        }
        Returns: {
          user_id: string
          full_name: string
          email: string
          role: Database["public"]["Enums"]["org_role"]
          status: Database["public"]["Enums"]["member_status"]
          created_at: string
          last_sign_in_at: string
          password_change_required: boolean
        }[]
      }
      log_security_event: {
        Args: {
          p_org: string
          p_action: string
          p_actor: string
          p_target_type: string
          p_target_id: string
          p_target_label: string
          p_metadata: Json
          p_ip_hash: string
        }
        Returns: undefined
      }
      media_finalize: {
        Args: {
          p_media: string
          p_expected_base: string
          p_public_base: string
          p_variant_widths: number[]
          p_width: number
          p_height: number
          p_blur: string
        }
        Returns: Json
      }
      media_mark_failed: {
        Args: {
          p_media: string
          p_error: string
        }
        Returns: boolean
      }
      media_queue_claim: {
        Args: {
          p_limit: number
        }
        Returns: {
          id: number
          org_id: string
          bucket: string
          path: string
        }[]
      }
      media_queue_done: {
        Args: {
          p_ids: number[]
        }
        Returns: number
      }
      media_storage_report: {
        Args: {
          p_org: string
        }
        Returns: Json
      }
      media_stray_objects: {
        Args: {
          p_limit: number
          p_scan?: number
        }
        Returns: {
          bucket: string
          path: string
          org_id: string
        }[]
      }
      media_upload_allowed: {
        Args: {
          p_org: string
          p_bytes: number
        }
        Returns: boolean
      }
      member_org_ids: {
        Args: never
        Returns: string[]
      }
      next_org_counter: {
        Args: {
          p_org: string
          p_scope: string
          p_period: number
        }
        Returns: number
      }
      org_dashboard: {
        Args: {
          p_org: string
          p_days?: number
        }
        Returns: Json
      }
      org_design_family_access: {
        Args: {
          p_org: string
        }
        Returns: {
          family_id: string
        }[]
      }
      org_member_mfa_status: {
        Args: {
          p_org: string
        }
        Returns: {
          user_id: string
          mfa_enabled: boolean
        }[]
      }
      org_mark_member_invitation_sent: {
        Args: {
          p_invitation: string
        }
        Returns: undefined
      }
      org_member_account_states: {
        Args: {
          p_org: string
        }
        Returns: {
          user_id: string
          account_pending: boolean
          invitation_status: string | null
          invitation_expires_at: string | null
          invitation_sent_at: string | null
        }[]
      }
      org_onboarding: {
        Args: {
          p_org: string
        }
        Returns: Json
      }
      org_send_member_invitation: {
        Args: {
          p_actor: string
          p_org: string
          p_user: string
          p_token_hash: string
        }
        Returns: {
          invitation_id: string
          email: string
          role: Database["public"]["Enums"]["org_role"]
          expires_at: string
          resent: boolean
        }[]
      }
      org_can: {
        Args: { p_org: string; p_key: string; p_op: string }
        Returns: string
      }
      org_feature_set: {
        Args: { p_org: string }
        Returns: {
          feature_key: string
          source: string
          writable: boolean
        }[]
      }
      org_has_feature_core: {
        Args: { p_org: string; p_key: string }
        Returns: boolean
      }
      org_has_feature: {
        Args: { p_org: string; p_key: string }
        Returns: boolean
      }
      org_entitlement: {
        Args: { p_org: string }
        Returns: {
          phase: string
          reason: string
          anchor: string | null
          days_over: number | null
          enforced: boolean
          can_write: boolean
          site_open: boolean
          can_crm: boolean
          paid_grace_days: number
          site_suspend_after_days: number
        }[]
      }
      org_plan: {
        Args: {
          p_org: string
        }
        Returns: {
          plan_id: string
          subscription_status: Database["public"]["Enums"]["subscription_status"]
          max_users: number
          max_properties: number
          max_storage_mb: number
          crm_enabled: boolean
          analytics_enabled: boolean
          pdf_enabled: boolean
          custom_domain_enabled: boolean
        }[]
      }
      org_usage: {
        Args: {
          p_org: string
        }
        Returns: Json
      }
      platform_add_domain: {
        Args: {
          p_org: string
          p_hostname: string
          p_primary?: boolean
        }
        Returns: string
      }
      platform_create_organization: {
        Args: {
          p_slug: string
          p_name: string
          p_prefix: string
          p_plan: string
          p_owner: string
          p_invite_token_hash?: string
        }
        Returns: string
      }
      domain_list: {
        Args: { p_actor: string; p_org: string; p_platform: boolean }
        Returns: {
          id: string
          hostname: string
          status: string
          is_primary: boolean
          verified_at: string | null
          activated_at: string | null
          verification_expires_at: string | null
          verification_nonce: string | null
          created_at: string
        }[]
      }
      domain_add: {
        Args: { p_actor: string; p_org: string; p_platform: boolean; p_id: string; p_hostname: string; p_nonce: string; p_token_hash: string }
        Returns: { id: string; hostname: string; status: string; verification_expires_at: string }[]
      }
      domain_rotate_verification: {
        Args: { p_actor: string; p_org: string; p_platform: boolean; p_id: string; p_nonce: string; p_token_hash: string }
        Returns: string
      }
      domain_check_begin: {
        Args: { p_actor: string; p_org: string; p_platform: boolean; p_id: string }
        Returns: { hostname: string; status: string; verification_nonce: string | null; verification_expires_at: string | null }[]
      }
      domain_mark_verified: {
        Args: { p_actor: string; p_org: string; p_platform: boolean; p_id: string; p_found_hashes: string[] }
        Returns: string
      }
      domain_mark_active: {
        Args: { p_actor: string; p_org: string; p_platform: boolean; p_id: string; p_manual: boolean }
        Returns: string
      }
      domain_set_primary: {
        Args: { p_actor: string; p_org: string; p_platform: boolean; p_id: string }
        Returns: undefined
      }
      domain_remove: {
        Args: { p_actor: string; p_org: string; p_platform: boolean; p_id: string }
        Returns: string
      }
      platform_send_owner_invitation: {
        Args: { p_org: string; p_token_hash: string }
        Returns: { invitation_id: string; email: string; expires_at: string; resent: boolean }[]
      }
      platform_mark_invitation_sent: {
        Args: { p_invitation: string }
        Returns: undefined
      }
      platform_revoke_owner_invitation: {
        Args: { p_org: string }
        Returns: undefined
      }
      platform_owner_invitation: {
        Args: { p_org: string }
        Returns: {
          id: string
          email: string
          status: string
          expires_at: string
          last_sent_at: string | null
          accepted_at: string | null
          revoked_at: string | null
          created_at: string
          account_pending: boolean
        }[]
      }
      karay_schema_version: {
        Args: never
        Returns: string
      }
      invitation_ttl: {
        Args: never
        Returns: unknown
      }
      invitation_lookup: {
        Args: { p_token_hash: string; p_ip_hash?: string }
        Returns: { result: string; email: string | null; organization_name: string | null; expires_at: string | null }[]
      }
      invitation_accept: {
        Args: { p_token_hash: string; p_ip_hash?: string }
        Returns: { result: string; invitation_id: string | null; organization_id: string | null; user_id: string | null; email: string | null }[]
      }
      org_member_invite_create: {
        Args: { p_actor: string; p_org: string; p_email: string; p_full_name: string; p_role: Database["public"]["Enums"]["org_role"]; p_token_hash: string; p_ip_hash?: string | null }
        Returns: { invite_id: string; invite_email: string; invite_expires_at: string }[]
      }
      org_member_invite_resend: {
        Args: { p_actor: string; p_org: string; p_invite: string; p_token_hash: string; p_ip_hash?: string | null }
        Returns: { invite_id: string; invite_email: string; invite_expires_at: string }[]
      }
      org_member_invite_mark_sent: {
        Args: { p_invite: string }
        Returns: undefined
      }
      org_member_invite_revoke: {
        Args: { p_actor: string; p_org: string; p_invite: string }
        Returns: undefined
      }
      member_invite_lookup: {
        Args: { p_token_hash: string; p_ip_hash?: string }
        Returns: {
          result: string
          organization_name: string | null
          invite_email: string | null
          invite_full_name: string | null
          invite_role: Database["public"]["Enums"]["org_role"] | null
          invite_expires_at: string | null
          mode: string | null
          account_id: string | null
          acceptable: boolean | null
        }[]
      }
      member_invite_accept: {
        Args: { p_token_hash: string; p_user: string | null; p_ip_hash?: string; p_aal2?: boolean }
        Returns: { result: string; invite_id: string | null; organization_id: string | null; invite_email: string | null; invite_role: Database["public"]["Enums"]["org_role"] | null }[]
      }
      member_invite_decline: {
        Args: { p_token_hash: string; p_ip_hash?: string }
        Returns: string
      }
      invitation_release: {
        Args: { p_invitation: string }
        Returns: undefined
      }
      platform_customer_overview: {
        Args: never
        Returns: {
          organization_id: string
          owner_user_id: string | null
          owner_email: string | null
          owner_pending: boolean
          invitation_status: string | null
          invitation_expires_at: string | null
          site_status: string
          published_version: number
          published_at: string | null
          domains_active: number
          domains_waiting: number
          domain_waiting_since: string | null
          onboarding: Json
          notes_count: number
          last_note_at: string | null
        }[]
      }
      platform_open_ended_orgs: { Args: never; Returns: string[] }
      platform_organizations: {
        Args: never
        Returns: {
          id: string
          slug: string
          name: string
          reference_prefix: string
          status: Database["public"]["Enums"]["org_status"]
          is_default: boolean
          created_at: string
          plan_id: string
          subscription_status: Database["public"]["Enums"]["subscription_status"]
          renewal_at: string
          trial_ends_at: string
          member_count: number
          property_count: number
          published_count: number
          storage_bytes: number
          leads_30d: number
          last_activity_at: string
          primary_domain: string
        }[]
      }
      platform_remove_domain: {
        Args: {
          p_id: string
        }
        Returns: undefined
      }
      platform_set_design_family: {
        Args: {
          p_family: string
          p_enabled: boolean
        }
        Returns: undefined
      }
      platform_set_org_design_families: {
        Args: {
          p_org: string
          p_families: string[]
        }
        Returns: undefined
      }
      org_setup_progress: {
        Args: { p_org: string; p_step: number; p_family?: string }
        Returns: string
      }
      org_setup_complete: {
        Args: { p_org: string; p_family: string; p_sections: Json }
        Returns: number
      }
      platform_admin_mfa_required: {
        Args: never
        Returns: boolean
      }
      platform_reopen_org_setup: {
        Args: { p_org: string; p_reason?: string }
        Returns: string
      }
      platform_change_trial_plan: {
        Args: { p_expected_plan: string; p_expected_trial_end: string; p_org: string; p_plan: string }
        Returns: Json
      }
      platform_set_trial_end: {
        Args: { p_ends_at: string; p_org: string }
        Returns: string
      }
      platform_apply_payment_event: {
        Args: {
          p_provider: string
          p_event_id: string
          p_kind: Database["public"]["Enums"]["payment_event_kind"]
          p_occurred_at: string
          p_subscription_ref?: string
          p_org?: string
          p_period_end?: string
          p_amount?: number
          p_currency?: Database["public"]["Enums"]["currency_code"]
          p_payload_sha256?: string
        }
        Returns: string
      }
      platform_extend_subscription: {
        Args: { p_org: string; p_period_end: string; p_note?: string }
        Returns: Json
      }
      platform_extend_subscription_typed: {
        Args: { p_org: string; p_period_end: string; p_type: string; p_amount?: string; p_paid_on?: string; p_document_no?: string; p_note?: string }
        Returns: Json
      }
      platform_correct_extension: {
        Args: {
          p_event: string
          p_expected_seq: number
          p_type: string
          p_amount: string | null
          p_paid_on: string | null
          p_document_no: string | null
          p_reason: string
        }
        Returns: Json
      }
      platform_extension_history: {
        Args: { p_org: string }
        Returns: {
          event_id: string
          seq: number
          extension_type: string
          amount: number | null
          currency: string | null
          paid_on: string | null
          document_no: string | null
          reason: string | null
          created_at: string
          created_by_name: string | null
        }[]
      }
      extension_refunds: {
        Args: { p_org?: string }
        Returns: { refund_id: string; event_id: string; organization_id: string; amount: number; currency: string; refunded_on: string }[]
      }
      office_payments: {
        Args: { p_org: string }
        Returns: {
          id: string
          organization_id: string
          created_at: string
          occurred_at: string | null
          period_end: string | null
          kind: string | null
          status: string
          provider: string
          provider_event_id: string
          extension_type: string | null
          amount: number | null
          currency: string | null
          paid_on: string | null
          refunds: Json
        }[]
      }
      platform_add_refund: {
        Args: { p_event: string; p_refund: string; p_amount: string; p_refunded_on: string; p_document_no?: string }
        Returns: Json
      }
      platform_correct_refund: {
        Args: {
          p_refund: string
          p_expected_seq: number
          p_voided: boolean
          p_amount: string | null
          p_refunded_on: string | null
          p_document_no: string | null
          p_reason: string
        }
        Returns: Json
      }
      platform_refund_history: {
        Args: { p_org: string }
        Returns: {
          event_id: string
          refund_id: string
          seq: number
          voided: boolean
          amount: number | null
          currency: string | null
          refunded_on: string | null
          document_no: string | null
          reason: string | null
          created_at: string
          created_by_name: string | null
        }[]
      }
      platform_set_org_plan_typed: {
        Args: {
          p_org: string
          p_plan: string
          p_status: Database["public"]["Enums"]["subscription_status"]
          p_renewal_at?: string
          p_type?: string
          p_amount?: string
          p_paid_on?: string
          p_document_no?: string
        }
        Returns: Json
      }
      platform_set_trial_end_typed: {
        Args: { p_org: string; p_ends_at: string; p_type?: string; p_amount?: string; p_paid_on?: string; p_document_no?: string }
        Returns: Json
      }
      extension_payments: {
        Args: { p_org?: string }
        Returns: {
          id: string
          organization_id: string
          created_at: string
          occurred_at: string | null
          period_end: string | null
          extension_type: string
          amount: number | null
          currency: string | null
          paid_on: string | null
          corrections: number | null
        }[]
      }
      platform_set_org_plan: {
        Args: {
          p_org: string
          p_plan: string
          p_renewal_at?: string
          p_status?: Database["public"]["Enums"]["subscription_status"]
        }
        Returns: undefined
      }
      platform_set_org_status: {
        Args: {
          p_org: string
          p_status: Database["public"]["Enums"]["org_status"]
        }
        Returns: undefined
      }
      platform_sites: {
        Args: never
        Returns: {
          organization_id: string
          slug: string
          name: string
          org_status: Database["public"]["Enums"]["org_status"]
          is_default: boolean
          site_status: string
          published_version: number
          has_unpublished_changes: boolean
          published_at: string
          draft_updated_at: string
          theme: string
          primary_domain: string
          logo_url: string
        }[]
      }
      platform_update_lead: {
        Args: {
          p_id: string
          p_status: string
          p_note?: string
        }
        Returns: undefined
      }
      platform_update_plan: {
        Args: {
          p_id: string
          p_name: string
          p_max_users: number
          p_max_properties: number
          p_max_storage_mb: number
          p_crm: boolean
          p_analytics: boolean
          p_pdf: boolean
          p_custom_domain: boolean
          p_price: number
        }
        Returns: undefined
      }
      platform_users: {
        Args: {
          p_search?: string
          p_limit?: number
        }
        Returns: {
          user_id: string
          email: string
          full_name: string
          is_super_admin: boolean
          created_at: string
          last_sign_in_at: string
          memberships: Json
        }[]
      }
      public_platform_profile: {
        Args: never
        Returns: {
          company_name: string
          tagline: string
          contact_email: string
          contact_phone: string
          whatsapp: string
          address: string
          city: string
          website_url: string
          linkedin_url: string
          instagram_url: string
          x_url: string
          youtube_url: string
          seo_title: string
          seo_description: string
          indexable: boolean
        }[]
      }
      release_flag: {
        Args: { p_key: string }
        Returns: boolean
      }
      platform_set_real_office: {
        Args: { p_org: string; p_real: boolean; p_slug: string }
        Returns: string
      }
      platform_set_site_only: {
        Args: { p_enabled: boolean; p_org: string }
        Returns: string
      }
      public_site_only: {
        Args: { p_org: string }
        Returns: boolean
      }
      public_site_state: {
        Args: { p_org: string }
        Returns: string
      }
      public_site_config: {
        Args: {
          p_org: string
        }
        Returns: {
          published: Json
          published_version: number
          site_status: string
          maintenance_message: string
          feature_overrides: Json
        }[]
      }
      public_tenant: {
        Args: {
          p_slug?: string
          p_hostname?: string
        }
        Returns: {
          id: string
          slug: string
          name: string
          is_default: boolean
          reference_prefix: string
          status: Database["public"]["Enums"]["org_status"]
        }[]
      }
      public_tenant_domains: {
        Args: {
          p_org: string
        }
        Returns: {
          hostname: string
          is_primary: boolean
        }[]
      }
      public_tenant_settings: {
        Args: {
          p_org: string
        }
        Returns: Database["public"]["Tables"]["organization_settings"]["Row"][]
      }
      purge_old_audit_logs: {
        Args: {
          p_days?: number
        }
        Returns: number
      }
      region_listing_counts: {
        Args: {
          p_org: string
        }
        Returns: {
          city_slug: string
          city_name: string
          district_slug: string
          district_name: string
          neighborhood_slug: string
          neighborhood_name: string
          listing_count: number
        }[]
      }
      region_price_stats: {
        Args: {
          p_org: string
          p_city: number
          p_district?: number
          p_neighborhood?: number
        }
        Returns: {
          listing_type: Database["public"]["Enums"]["listing_type"]
          currency: Database["public"]["Enums"]["currency_code"]
          listing_count: number
          min_price: number
          median_price: number
          max_price: number
          median_price_per_m2: number
        }[]
      }
      reorder_property_media: {
        Args: {
          p_property_id: string
          p_ids: string[]
        }
        Returns: undefined
      }
      session_aal: {
        Args: never
        Returns: string
      }
      session_context: {
        Args: {
          p_preferred_org?: string
          p_host_key?: string
        }
        Returns: Json
      }
      set_property_cover: {
        Args: {
          p_media_id: string
        }
        Returns: undefined
      }
      set_require_admin_mfa: {
        Args: {
          p_org: string
          p_value: boolean
        }
        Returns: undefined
      }
      similar_properties: {
        Args: {
          p_property_id: string
          p_limit?: number
        }
        Returns: {
          id: string
          score: number
        }[]
      }
      site_apply_brand: {
        Args: {
          p_org: string
          p_brand: Json
        }
        Returns: undefined
      }
      site_apply_design: {
        Args: {
          p_org: string
          p_family: string
          p_sections: Json
        }
        Returns: number
      }
      site_brand_columns: {
        Args: never
        Returns: string[]
      }
      site_brand_snapshot: {
        Args: {
          p_org: string
        }
        Returns: Json
      }
      site_discard_draft: {
        Args: {
          p_org: string
        }
        Returns: undefined
      }
      site_publish: {
        Args: {
          p_org: string
          p_note?: string
        }
        Returns: number
      }
      site_rollback: {
        Args: {
          p_org: string
          p_version: number
        }
        Returns: number
      }
      site_save_draft: {
        Args: {
          p_expected_updated_at?: string
          p_org: string
          p_section: string
          p_value: Json
        }
        Returns: string
      }
      site_set_features: {
        Args: {
          p_org: string
          p_overrides: Json
        }
        Returns: undefined
      }
      site_set_status: {
        Args: {
          p_org: string
          p_status: string
          p_message?: string
        }
        Returns: undefined
      }
      slugify: {
        Args: {
          p_text: string
        }
        Returns: string
      }
      stale_media: {
        Args: {
          p_older_than?: string
        }
        Returns: {
          id: string
          organization_id: string
          original_path: string
          public_base: string
          variant_widths: number[]
        }[]
      }
      submit_lead: {
        Args: {
          p_org: string
          p_full_name: string
          p_phone: string
          p_email: string
          p_message: string
          p_property_id: string
          p_source: Database["public"]["Enums"]["lead_source"]
          p_intent: Database["public"]["Enums"]["lead_intent"]
          p_details: Json
          p_appointment_at: string
          p_kvkk_consent: boolean
          p_ip_hash: string
          p_user_agent: string
        }
        Returns: string
      }
      submit_platform_lead: {
        Args: {
          p_kind: string
          p_full_name: string
          p_email: string
          p_phone: string
          p_company: string
          p_city: string
          p_message: string
          p_kvkk_consent: boolean
          p_ip_hash: string
          p_user_agent: string
        }
        Returns: string
      }
      track_event: {
        Args: {
          p_property_id: string
          p_event: Database["public"]["Enums"]["property_event_type"]
          p_session_hash: string
        }
        Returns: boolean
      }
      unique_slug: {
        Args: {
          p_table: string
          p_org: string
          p_slug: string
          p_id: string
        }
        Returns: string
      }
      user_has_mfa: {
        Args: never
        Returns: boolean
      }
      user_org_ids: {
        Args: {
          p_permission?: string
        }
        Returns: string[]
      }
      write_audit: {
        Args: {
          p_org: string
          p_action: string
          p_target_type: string
          p_target_id: string
          p_target_label: string
          p_metadata?: Json
        }
        Returns: undefined
      }
    }
    Enums: {
      appointment_status: "requested" | "confirmed" | "completed" | "cancelled"
      content_status: "draft" | "published"
      currency_code: "TRY" | "USD" | "EUR"
      lead_activity_kind: "note" | "status_change" | "call" | "whatsapp" | "email" | "meeting" | "system"
      lead_intent: "buy" | "rent" | "sell" | "let" | "valuation" | "other"
      lead_source: "website" | "whatsapp" | "phone" | "listing" | "contact_form" | "appointment" | "manual" | "qr"
      lead_status: "new" | "contacted" | "meeting" | "appointment" | "follow_up" | "closed" | "cancelled"
      listing_status: "draft" | "pending" | "published" | "archived" | "sold" | "rented"
      listing_type: "sale" | "rent"
      location_precision: "exact" | "approximate" | "neighborhood"
      media_kind: "property_photo" | "post_cover" | "general"
      media_status: "pending" | "ready" | "failed"
      member_status: "active" | "disabled"
      org_role: "owner" | "admin" | "agent" | "editor" | "viewer"
      org_status: "active" | "suspended" | "cancelled"
      payment_event_kind: "payment_succeeded" | "payment_failed" | "payment_pending" | "subscription_cancelled" | "refund"
      property_category: "konut" | "ticari" | "arsa" | "diger"
      property_event_type: "view" | "phone_click" | "whatsapp_click" | "contact_form" | "favorite_add" | "share" | "appointment_request" | "qr_visit" | "compare_add"
      subscription_status: "trialing" | "active" | "past_due" | "cancelled" | "expired"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type PublicSchema = Database["public"]

export type Tables<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Row"]
export type TablesInsert<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Insert"]
export type TablesUpdate<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Update"]
export type Enums<T extends keyof PublicSchema["Enums"]> = PublicSchema["Enums"][T]
export type FunctionReturns<T extends keyof PublicSchema["Functions"]> = PublicSchema["Functions"][T]["Returns"]
