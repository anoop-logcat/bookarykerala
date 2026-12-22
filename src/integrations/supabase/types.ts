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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      ad_events: {
        Row: {
          ad_id: string
          created_at: string
          event_type: string
          id: string
          session_id: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          ad_id: string
          created_at?: string
          event_type: string
          id?: string
          session_id?: string | null
          user_id?: string | null
        }
        Update: {
          ad_id?: string
          created_at?: string
          event_type?: string
          id?: string
          session_id?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ad_events_ad_id_fkey"
            columns: ["ad_id"]
            isOneToOne: false
            referencedRelation: "advertisements"
            referencedColumns: ["id"]
          },
        ]
      }
      adsense_events: {
        Row: {
          created_at: string
          device: string | null
          event_type: string
          id: string
          path: string | null
          session_id: string | null
          slot_id: string | null
          slot_key: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          device?: string | null
          event_type: string
          id?: string
          path?: string | null
          session_id?: string | null
          slot_id?: string | null
          slot_key: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          device?: string | null
          event_type?: string
          id?: string
          path?: string | null
          session_id?: string | null
          slot_id?: string | null
          slot_key?: string
          user_id?: string | null
        }
        Relationships: []
      }
      advertisements: {
        Row: {
          auto_close_seconds: number
          banner_image_path: string | null
          banner_image_url: string | null
          banner_position: string | null
          created_at: string
          created_by: string | null
          cta_text: string | null
          cta_url: string | null
          description: string | null
          end_date: string | null
          id: string
          image_path: string | null
          image_url: string
          library_id: string | null
          name: string
          placements: string[]
          popup_image_path: string | null
          popup_image_url: string | null
          start_date: string | null
          status: string
          title: string | null
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auto_close_seconds?: number
          banner_image_path?: string | null
          banner_image_url?: string | null
          banner_position?: string | null
          created_at?: string
          created_by?: string | null
          cta_text?: string | null
          cta_url?: string | null
          description?: string | null
          end_date?: string | null
          id?: string
          image_path?: string | null
          image_url: string
          library_id?: string | null
          name: string
          placements?: string[]
          popup_image_path?: string | null
          popup_image_url?: string | null
          start_date?: string | null
          status?: string
          title?: string | null
          type: string
          updated_at?: string
        }
        Update: {
          auto_close_seconds?: number
          banner_image_path?: string | null
          banner_image_url?: string | null
          banner_position?: string | null
          created_at?: string
          created_by?: string | null
          cta_text?: string | null
          cta_url?: string | null
          description?: string | null
          end_date?: string | null
          id?: string
          image_path?: string | null
          image_url?: string
          library_id?: string | null
          name?: string
          placements?: string[]
          popup_image_path?: string | null
          popup_image_url?: string | null
          start_date?: string | null
          status?: string
          title?: string | null
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "advertisements_library_id_fkey"
            columns: ["library_id"]
            isOneToOne: false
            referencedRelation: "libraries"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_chat_messages: {
        Row: {
          content: string
          created_at: string
          id: string
          library_id: string | null
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          id?: string
          library_id?: string | null
          role: string
          user_id: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          library_id?: string | null
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_chat_messages_library_id_fkey"
            columns: ["library_id"]
            isOneToOne: false
            referencedRelation: "libraries"
            referencedColumns: ["id"]
          },
        ]
      }
      app_settings: {
        Row: {
          key: string
          updated_at: string
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Update: {
          key?: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      book_description_drafts: {
        Row: {
          book_id: string
          draft: string
          status: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          book_id: string
          draft?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          book_id?: string
          draft?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "book_description_drafts_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: true
            referencedRelation: "book_works"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "book_description_drafts_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: true
            referencedRelation: "books"
            referencedColumns: ["id"]
          },
        ]
      }
      book_metadata_matches: {
        Row: {
          book_id: string
          checked_at: string
          done_at: string | null
          found: Json | null
          signature: string
          sources: string[]
          status: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          book_id: string
          checked_at?: string
          done_at?: string | null
          found?: Json | null
          signature: string
          sources?: string[]
          status: string
          used_at?: string | null
        }
        Update: {
          book_id?: string
          checked_at?: string
          done_at?: string | null
          found?: Json | null
          signature?: string
          sources?: string[]
          status?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "book_metadata_matches_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: true
            referencedRelation: "book_works"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "book_metadata_matches_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: true
            referencedRelation: "books"
            referencedColumns: ["id"]
          },
        ]
      }
      book_suggestions: {
        Row: {
          author: string | null
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          id: string
          note: string | null
          publisher: string | null
          status: string
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          author?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          note?: string | null
          publisher?: string | null
          status?: string
          title: string
          user_id: string
        }
        Update: {
          author?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          note?: string | null
          publisher?: string | null
          status?: string
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      books: {
        Row: {
          author: string
          author_ml: string | null
          availability: string
          cover_color: string
          cover_reviewed_at: string | null
          cover_reviewed_by: string | null
          cover_url: string | null
          created_at: string
          description: string | null
          genre: string
          genre_ml: string | null
          id: string
          is_popular: boolean
          isbn: string | null
          language: string | null
          library_id: string | null
          original_author: string | null
          pages: number | null
          published_year: number | null
          publisher: string | null
          rating: number
          rent_price: number
          shelf_code: string | null
          shelf_code_num: number | null
          shelf_no: number | null
          title: string
          title_key: string | null
          title_ml: string | null
          updated_at: string
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          author: string
          author_ml?: string | null
          availability?: string
          cover_color?: string
          cover_reviewed_at?: string | null
          cover_reviewed_by?: string | null
          cover_url?: string | null
          created_at?: string
          description?: string | null
          genre: string
          genre_ml?: string | null
          id?: string
          is_popular?: boolean
          isbn?: string | null
          language?: string | null
          library_id?: string | null
          original_author?: string | null
          pages?: number | null
          published_year?: number | null
          publisher?: string | null
          rating?: number
          rent_price?: number
          shelf_code?: string | null
          shelf_code_num?: never
          shelf_no?: never
          title: string
          title_key?: never
          title_ml?: string | null
          updated_at?: string
          work_id?: string | null
        }
        Update: {
          author?: string
          author_ml?: string | null
          availability?: string
          cover_color?: string
          cover_reviewed_at?: string | null
          cover_reviewed_by?: string | null
          cover_url?: string | null
          created_at?: string
          description?: string | null
          genre?: string
          genre_ml?: string | null
          id?: string
          is_popular?: boolean
          isbn?: string | null
          language?: string | null
          library_id?: string | null
          original_author?: string | null
          pages?: number | null
          published_year?: number | null
          publisher?: string | null
          rating?: number
          rent_price?: number
          shelf_code?: string | null
          shelf_code_num?: never
          shelf_no?: never
          title?: string
          title_key?: never
          title_ml?: string | null
          updated_at?: string
          work_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "books_library_id_fkey"
            columns: ["library_id"]
            isOneToOne: false
            referencedRelation: "libraries"
            referencedColumns: ["id"]
          },
        ]
      }
      credit_usage_log: {
        Row: {
          created_at: string
          created_by: string | null
          credits_remaining: number | null
          credits_used: number
          id: string
          month: string
          note: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          credits_remaining?: number | null
          credits_used?: number
          id?: string
          month: string
          note?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          credits_remaining?: number | null
          credits_used?: number
          id?: string
          month?: string
          note?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      favorites: {
        Row: {
          book_id: string
          created_at: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          book_id: string
          created_at?: string
          id?: string
          user_id: string
        }
        Update: {
          book_id?: string
          created_at?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "favorites_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "book_works"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "favorites_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "books"
            referencedColumns: ["id"]
          },
        ]
      }
      libraries: {
        Row: {
          created_at: string
          id: string
          is_default: boolean
          location: string | null
          logo_url: string | null
          name: string
          name_ml: string | null
          registration_number: string | null
          slug: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_default?: boolean
          location?: string | null
          logo_url?: string | null
          name: string
          name_ml?: string | null
          registration_number?: string | null
          slug: string
        }
        Update: {
          created_at?: string
          id?: string
          is_default?: boolean
          location?: string | null
          logo_url?: string | null
          name?: string
          name_ml?: string | null
          registration_number?: string | null
          slug?: string
        }
        Relationships: []
      }
      library_memberships: {
        Row: {
          created_at: string
          id: string
          joined_at: string
          library_id: string
          membership_number: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          joined_at?: string
          library_id: string
          membership_number?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          joined_at?: string
          library_id?: string
          membership_number?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "library_memberships_library_id_fkey"
            columns: ["library_id"]
            isOneToOne: false
            referencedRelation: "libraries"
            referencedColumns: ["id"]
          },
        ]
      }
      library_post_comments: {
        Row: {
          body: string
          created_at: string
          id: string
          post_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          id?: string
          post_id: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          post_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "library_post_comments_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "library_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      library_post_likes: {
        Row: {
          created_at: string
          post_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          post_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          post_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "library_post_likes_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "library_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      library_posts: {
        Row: {
          author_id: string
          body: string | null
          created_at: string
          id: string
          image_url: string | null
          library_id: string
          title: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          body?: string | null
          created_at?: string
          id?: string
          image_url?: string | null
          library_id: string
          title?: string | null
          updated_at?: string
        }
        Update: {
          author_id?: string
          body?: string | null
          created_at?: string
          id?: string
          image_url?: string | null
          library_id?: string
          title?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "library_posts_library_id_fkey"
            columns: ["library_id"]
            isOneToOne: false
            referencedRelation: "libraries"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          body: string | null
          book_id: string | null
          created_at: string
          id: string
          kind: string
          link_url: string | null
          pushed_at: string | null
          read_at: string | null
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          book_id?: string | null
          created_at?: string
          id?: string
          kind: string
          link_url?: string | null
          pushed_at?: string | null
          read_at?: string | null
          title: string
          user_id: string
        }
        Update: {
          body?: string | null
          book_id?: string | null
          created_at?: string
          id?: string
          kind?: string
          link_url?: string | null
          pushed_at?: string | null
          read_at?: string | null
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "book_works"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "books"
            referencedColumns: ["id"]
          },
        ]
      }
      profile_cards: {
        Row: {
          created_at: string
          display_name: string
          id: string
          tag: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name?: string
          id: string
          tag?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          display_name?: string
          id?: string
          tag?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profile_cards_id_fkey"
            columns: ["id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profile_view_log: {
        Row: {
          context: string
          created_at: string
          id: string
          viewed_profile_id: string
          viewer_id: string | null
        }
        ComputedFields: never
        Insert: {
          context?: string
          created_at?: string
          id?: string
          viewed_profile_id: string
          viewer_id?: string | null
        }
        Update: {
          context?: string
          created_at?: string
          id?: string
          viewed_profile_id?: string
          viewer_id?: string | null
        }
        Relationships: []
      }
      profiles: {
        Row: {
          address: string | null
          avatar_url: string | null
          created_at: string
          display_name: string
          id: string
          phone: string | null
          restricted_at: string | null
          restricted_by: string | null
          restricted_reason: string | null
          tag: string | null
          updated_at: string
          wallet_balance: number
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          avatar_url?: string | null
          created_at?: string
          display_name?: string
          id: string
          phone?: string | null
          restricted_at?: string | null
          restricted_by?: string | null
          restricted_reason?: string | null
          tag?: string | null
          updated_at?: string
          wallet_balance?: number
        }
        Update: {
          address?: string | null
          avatar_url?: string | null
          created_at?: string
          display_name?: string
          id?: string
          phone?: string | null
          restricted_at?: string | null
          restricted_by?: string | null
          restricted_reason?: string | null
          tag?: string | null
          updated_at?: string
          wallet_balance?: number
        }
        Relationships: []
      }
      push_dispatch_config: {
        Row: {
          id: number
          secret: string
        }
        ComputedFields: never
        Insert: {
          id?: number
          secret?: string
        }
        Update: {
          id?: number
          secret?: string
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          last_used_at: string | null
          p256dh: string
          user_agent: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          last_used_at?: string | null
          p256dh: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          last_used_at?: string | null
          p256dh?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      reading_diary: {
        Row: {
          book_id: string | null
          created_at: string
          id: string
          note: string
          progress_pct: number
          rating: number | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          book_id?: string | null
          created_at?: string
          id?: string
          note: string
          progress_pct?: number
          rating?: number | null
          updated_at?: string
          user_id: string
        }
        Update: {
          book_id?: string | null
          created_at?: string
          id?: string
          note?: string
          progress_pct?: number
          rating?: number | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reading_diary_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "book_works"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reading_diary_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "books"
            referencedColumns: ["id"]
          },
        ]
      }
      rental_status_public: {
        Row: {
          book_id: string
          due_at: string | null
          rental_id: string
          returned_at: string | null
          tracking_status: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          book_id: string
          due_at?: string | null
          rental_id: string
          returned_at?: string | null
          tracking_status?: string | null
          updated_at?: string
        }
        Update: {
          book_id?: string
          due_at?: string | null
          rental_id?: string
          returned_at?: string | null
          tracking_status?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      rentals: {
        Row: {
          book_id: string
          delivered_notified_at: string | null
          delivery_address: string | null
          due_at: string
          fine_amount: number
          id: string
          last_reminder_days: number | null
          price_paid: number
          reminder_sent_at: string | null
          rented_at: string
          reserved_until: string | null
          return_requested_at: string | null
          returned_at: string | null
          tracking_status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          book_id: string
          delivered_notified_at?: string | null
          delivery_address?: string | null
          due_at?: string
          fine_amount?: number
          id?: string
          last_reminder_days?: number | null
          price_paid: number
          reminder_sent_at?: string | null
          rented_at?: string
          reserved_until?: string | null
          return_requested_at?: string | null
          returned_at?: string | null
          tracking_status?: string
          user_id: string
        }
        Update: {
          book_id?: string
          delivered_notified_at?: string | null
          delivery_address?: string | null
          due_at?: string
          fine_amount?: number
          id?: string
          last_reminder_days?: number | null
          price_paid?: number
          reminder_sent_at?: string | null
          rented_at?: string
          reserved_until?: string | null
          return_requested_at?: string | null
          returned_at?: string | null
          tracking_status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rentals_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "book_works"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rentals_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "books"
            referencedColumns: ["id"]
          },
        ]
      }
      reviews: {
        Row: {
          body: string
          book_id: string
          created_at: string
          favorite_quote: string | null
          id: string
          rating: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string
          book_id: string
          created_at?: string
          favorite_quote?: string | null
          id?: string
          rating: number
          updated_at?: string
          user_id: string
        }
        Update: {
          body?: string
          book_id?: string
          created_at?: string
          favorite_quote?: string | null
          id?: string
          rating?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reviews_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "book_works"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reviews_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "books"
            referencedColumns: ["id"]
          },
        ]
      }
      title_profiles: {
        Row: {
          author: string
          author_ml: string | null
          cover_color: string | null
          cover_url: string | null
          created_at: string
          description: string | null
          genre: string | null
          genre_ml: string | null
          language: string | null
          original_author: string | null
          pages: number | null
          published_year: number | null
          publisher: string | null
          rating: number
          reviews_count: number
          title: string
          title_key: string
          title_ml: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          author: string
          author_ml?: string | null
          cover_color?: string | null
          cover_url?: string | null
          created_at?: string
          description?: string | null
          genre?: string | null
          genre_ml?: string | null
          language?: string | null
          original_author?: string | null
          pages?: number | null
          published_year?: number | null
          publisher?: string | null
          rating?: number
          reviews_count?: number
          title: string
          title_key: string
          title_ml?: string | null
          updated_at?: string
        }
        Update: {
          author?: string
          author_ml?: string | null
          cover_color?: string | null
          cover_url?: string | null
          created_at?: string
          description?: string | null
          genre?: string | null
          genre_ml?: string | null
          language?: string | null
          original_author?: string | null
          pages?: number | null
          published_year?: number | null
          publisher?: string | null
          rating?: number
          reviews_count?: number
          title?: string
          title_key?: string
          title_ml?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      transaction_log: {
        Row: {
          action: string
          actor_id: string | null
          actor_name: string | null
          book_id: string | null
          book_title: string | null
          created_at: string
          id: string
          library_id: string | null
          metadata: NonNullable<Json>
          subject_user_id: string | null
          subject_user_name: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          actor_name?: string | null
          book_id?: string | null
          book_title?: string | null
          created_at?: string
          id?: string
          library_id?: string | null
          metadata?: NonNullable<Json>
          subject_user_id?: string | null
          subject_user_name?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          actor_name?: string | null
          book_id?: string | null
          book_title?: string | null
          created_at?: string
          id?: string
          library_id?: string | null
          metadata?: NonNullable<Json>
          subject_user_id?: string | null
          subject_user_name?: string | null
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          library_id: string | null
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          library_id?: string | null
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          library_id?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_roles_library_id_fkey"
            columns: ["library_id"]
            isOneToOne: false
            referencedRelation: "libraries"
            referencedColumns: ["id"]
          },
        ]
      }
      visitor_pings: {
        Row: {
          created_at: string
          id: string
          path: string | null
          referrer: string | null
          session_id: string
          user_agent: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          path?: string | null
          referrer?: string | null
          session_id: string
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          path?: string | null
          referrer?: string | null
          session_id?: string
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      waitlist: {
        Row: {
          book_id: string
          created_at: string
          delivery_address: string | null
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          book_id: string
          created_at?: string
          delivery_address?: string | null
          id?: string
          user_id: string
        }
        Update: {
          book_id?: string
          created_at?: string
          delivery_address?: string | null
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "waitlist_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "book_works"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "waitlist_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "books"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      book_works: {
        Row: {
          author: string | null
          author_ml: string | null
          availability: string | null
          copies_available: number | null
          copies_total: number | null
          copy_racks: Json | null
          copy_shelf_codes: string[] | null
          cover_color: string | null
          cover_url: string | null
          created_at: string | null
          description: string | null
          genre: string | null
          genre_ml: string | null
          id: string | null
          is_out: boolean | null
          is_popular: boolean | null
          language: string | null
          library_id: string | null
          original_author: string | null
          pages: number | null
          published_year: number | null
          publisher: string | null
          rating: number | null
          rent_price: number | null
          shelf_code: string | null
          shelf_code_num: number | null
          shelf_no: number | null
          stock_rank: number | null
          title: string | null
          title_ml: string | null
          updated_at: string | null
          work_id: string | null
        }
        ComputedFields: never
        Insert: {
          author?: string | null
          author_ml?: string | null
          availability?: string | null
          copies_available?: never
          copies_total?: never
          copy_racks?: never
          copy_shelf_codes?: never
          cover_color?: string | null
          cover_url?: never
          created_at?: string | null
          description?: string | null
          genre?: string | null
          genre_ml?: string | null
          id?: string | null
          is_out?: never
          is_popular?: boolean | null
          language?: string | null
          library_id?: string | null
          original_author?: string | null
          pages?: number | null
          published_year?: number | null
          publisher?: string | null
          rating?: number | null
          rent_price?: number | null
          shelf_code?: string | null
          shelf_code_num?: number | null
          shelf_no?: number | null
          stock_rank?: never
          title?: string | null
          title_ml?: string | null
          updated_at?: string | null
          work_id?: string | null
        }
        Update: {
          author?: string | null
          author_ml?: string | null
          availability?: string | null
          copies_available?: never
          copies_total?: never
          copy_racks?: never
          copy_shelf_codes?: never
          cover_color?: string | null
          cover_url?: never
          created_at?: string | null
          description?: string | null
          genre?: string | null
          genre_ml?: string | null
          id?: string | null
          is_out?: never
          is_popular?: boolean | null
          language?: string | null
          library_id?: string | null
          original_author?: string | null
          pages?: number | null
          published_year?: number | null
          publisher?: string | null
          rating?: number | null
          rent_price?: number | null
          shelf_code?: string | null
          shelf_code_num?: number | null
          shelf_no?: number | null
          stock_rank?: never
          title?: string | null
          title_ml?: string | null
          updated_at?: string | null
          work_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "books_library_id_fkey"
            columns: ["library_id"]
            isOneToOne: false
            referencedRelation: "libraries"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles_public: {
        Row: {
          created_at: string | null
          display_name: string | null
          id: string | null
          tag: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          display_name?: string | null
          id?: string | null
          tag?: string | null
        }
        Update: {
          created_at?: string | null
          display_name?: string | null
          id?: string | null
          tag?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "profile_cards_id_fkey"
            columns: ["id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      _actor_name: { Args: { _uid: string }; Returns: string }
      _book_meta: {
        Args: { _book_id: string }
        Returns: {
          library_id: string
          title: string
        }[]
      }
      _fanout_staff_notify: {
        Args: {
          _body: string
          _book_id: string
          _kind: string
          _library_id: string
          _link: string
          _title: string
        }
        Returns: undefined
      }
      ad_stats: { Args: { _ad_id: string }; Returns: Json }
      admin_data_snapshot: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_grant_librarian: { Args: { _email: string }; Returns: Json }
      admin_grant_librarian_for_library: {
        Args: { _email: string; _library_id: string }
        Returns: Json
      }
      admin_growth_series: {
        Args: Record<PropertyKey, never>
        Returns: {
          cum_members: number
          cum_rentals: number
          month: string
          new_members: number
          new_rentals: number
          new_reviews: number
        }[]
      }
      admin_list_librarians: {
        Args: Record<PropertyKey, never>
        Returns: {
          display_name: string
          email: string
          granted_at: string
          user_id: string
        }[]
      }
      admin_list_staff_roles: {
        Args: Record<PropertyKey, never>
        Returns: {
          display_name: string
          email: string
          granted_at: string
          library_id: string
          library_name: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }[]
      }
      admin_list_users: {
        Args: Record<PropertyKey, never>
        Returns: {
          active_rentals: number
          created_at: string
          display_name: string
          email: string
          restricted_at: string
          restricted_reason: string
          roles: Database["public"]["Enums"]["app_role"][]
          total_rentals: number
          user_id: string
          wallet_balance: number
        }[]
      }
      admin_profile_view_log: {
        Args: { _days?: number; _limit?: number }
        Returns: {
          context: string
          created_at: string
          id: string
          viewed_email: string
          viewed_name: string
          viewed_profile_id: string
          viewer_email: string
          viewer_id: string
          viewer_name: string
        }[]
      }
      admin_revoke_librarian: { Args: { _email: string }; Returns: Json }
      admin_revoke_librarian_for_library: {
        Args: { _email: string; _library_id: string }
        Returns: Json
      }
      admin_set_user_restriction: {
        Args: { _email: string; _reason?: string; _restricted: boolean }
        Returns: Json
      }
      admin_set_user_role: {
        Args: {
          _email: string
          _enabled: boolean
          _role: Database["public"]["Enums"]["app_role"]
        }
        Returns: Json
      }
      admin_visitor_stats: {
        Args: { _days?: number }
        Returns: {
          anon_sessions: number
          bucket_start: string
          total_pings: number
          unique_sessions: number
          unique_users: number
        }[]
      }
      adsense_stats: { Args: { _days?: number }; Returns: Json }
      book_availability: { Args: { _book_id: string }; Returns: Json }
      book_copies_for_work: {
        Args: { _work_id: string }
        Returns: {
          availability: string
          id: string
          library_id: string
          shelf_code: string
        }[]
      }
      bulk_update_book_availability: {
        Args: { p_available_shelf_codes: string[]; p_library_id: string }
        Returns: undefined
      }
      can_edit_book: { Args: { _book_id: string }; Returns: boolean }
      cancel_rental_request: { Args: { _rental_id: string }; Returns: Json }
      claim_reservation: { Args: { _rental_id: string }; Returns: Json }
      decline_reservation: { Args: { _rental_id: string }; Returns: Json }
      enqueue_my_due_reminders: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      expire_stale_reservations: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      genre_facets: {
        Args: { _library_id?: string }
        Returns: {
          count: number
          genre: string
          genre_ml: string
        }[]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      has_role_in_library: {
        Args: {
          _library_id: string
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      home_data: {
        Args: {
          _latest_limit?: number
          _library_id?: string
          _popular_limit?: number
        }
        Returns: Json
      }
      is_profile_visible_to_staff: {
        Args: { _profile_id: string }
        Returns: boolean
      }
      is_staff_for_library: { Args: { _library_id: string }; Returns: boolean }
      is_user_restricted: { Args: { _user_id: string }; Returns: boolean }
      join_library_membership: { Args: { _library_id: string }; Returns: Json }
      librarian_add_member: {
        Args: {
          _address?: string
          _display_name?: string
          _email: string
          _phone?: string
        }
        Returns: Json
      }
      librarian_decide_suggestion: {
        Args: { _decision: string; _id: string; _note?: string }
        Returns: Json
      }
      librarian_log_rental: {
        Args: {
          _book_id: string
          _due_at?: string
          _rented_at?: string
          _returned_at?: string
          _user_id: string
        }
        Returns: Json
      }
      librarian_mark_rented: { Args: { _rental_id: string }; Returns: Json }
      librarian_mark_returned: { Args: { _rental_id: string }; Returns: Json }
      librarian_set_availability: {
        Args: { _availability: string; _book_id: string }
        Returns: Json
      }
      librarian_set_return: {
        Args: { _rental_id: string; _returned_at: string }
        Returns: Json
      }
      library_inventory_overview: {
        Args: Record<PropertyKey, never>
        Returns: {
          active_rentals: number
          copies: number
          copies_available: number
          copies_out: number
          library_id: string
          library_name: string
          pending_requests: number
          unique_titles: number
        }[]
      }
      library_members: {
        Args: { _library_id: string }
        Returns: {
          display_name: string
          email: string
          joined_at: string
          last_rental: string
          membership_number: string
          phone: string
          rental_count: number
          user_id: string
        }[]
      }
      library_top_readers: {
        Args: { _library_id: string; _limit?: number }
        Returns: {
          books_read: number
          display_name: string
          email: string
          favorite_genre: string
          rental_count: number
          reviews_count: number
          user_id: string
        }[]
      }
      log_profile_view: {
        Args: { _context?: string; _profile_id: string }
        Returns: undefined
      }
      merge_book_copies:
        | { Args: { _ids: string[] }; Returns: Json }
        | { Args: { _ids: string[]; _overrides?: Json }; Returns: Json }
      my_librarian_library_ids: {
        Args: { _user_id: string }
        Returns: {
          library_id: string
        }[]
      }
      my_memberships: {
        Args: Record<PropertyKey, never>
        Returns: {
          joined_at: string
          library_id: string
          library_name: string
          library_name_ml: string
          library_slug: string
          membership_number: string
        }[]
      }
      my_staff_libraries: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      publish_book_description: {
        Args: { _book_id: string }
        Returns: undefined
      }
      reading_insights: { Args: { _user_id: string }; Returns: Json }
      rent_book: {
        Args: { _address?: string; _book_id: string; _phone?: string }
        Returns: Json
      }
      request_return: { Args: { _rental_id: string }; Returns: Json }
      set_my_membership_number: {
        Args: { _library_id: string; _number: string }
        Returns: Json
      }
      set_my_phone: { Args: { _phone: string }; Returns: undefined }
      show_limit: { Args: Record<PropertyKey, never>; Returns: number }
      show_trgm: { Args: { "": string }; Returns: string[] }
      staff_search_members: {
        Args: { _limit?: number; _query: string }
        Returns: {
          display_name: string
          email: string
          phone: string
          user_id: string
        }[]
      }
      staff_set_membership_number: {
        Args: { _library_id: string; _number: string; _user_id: string }
        Returns: Json
      }
      staff_user_summary: { Args: { _user_id: string }; Returns: Json }
      staff_users_by_ids: {
        Args: { _ids: string[] }
        Returns: {
          display_name: string
          email: string
          phone: string
          user_id: string
        }[]
      }
      sync_title_profile: { Args: { _key: string }; Returns: undefined }
      title_key_of: {
        Args: { _author: string; _title: string }
        Returns: string
      }
      top_up_wallet: { Args: { _amount: number }; Returns: number }
      update_my_profile:
        | {
            Args: {
              _address?: string
              _avatar_url?: string
              _display_name?: string
              _phone?: string
              _tag?: string
            }
            Returns: {
              address: string | null
              avatar_url: string | null
              created_at: string
              display_name: string
              id: string
              phone: string | null
              restricted_at: string | null
              restricted_by: string | null
              restricted_reason: string | null
              tag: string | null
              updated_at: string
              wallet_balance: number
            }
            SetofOptions: {
              from: "*"
              to: "profiles"
              isOneToOne: true
              isSetofReturn: false
            }
          }
        | {
            Args: { _updates: Json }
            Returns: {
              address: string | null
              avatar_url: string | null
              created_at: string
              display_name: string
              id: string
              phone: string | null
              restricted_at: string | null
              restricted_by: string | null
              restricted_reason: string | null
              tag: string | null
              updated_at: string
              wallet_balance: number
            }
            SetofOptions: {
              from: "*"
              to: "profiles"
              isOneToOne: true
              isSetofReturn: false
            }
          }
      user_rental_history: {
        Args: { _library_id?: string; _user_id: string }
        Returns: Json
      }
      waitlist_position: { Args: { _book_id: string }; Returns: number }
    }
    Enums: {
      app_role: "admin" | "librarian" | "reader"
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
    Enums: {
      app_role: ["admin", "librarian", "reader"],
    },
  },
} as const
