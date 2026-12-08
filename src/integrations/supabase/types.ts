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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      ai_usage: {
        Row: {
          company_id: string
          created_at: string
          id: string
          input_tokens: number
          kind: string
          output_tokens: number
        }
        Insert: {
          company_id: string
          created_at?: string
          id?: string
          input_tokens?: number
          kind: string
          output_tokens?: number
        }
        Update: {
          company_id?: string
          created_at?: string
          id?: string
          input_tokens?: number
          kind?: string
          output_tokens?: number
        }
        Relationships: []
      }
      allowance_entries: {
        Row: {
          company_id: string
          employee_id: string
          expense_id: string
          id: string
          meal_amount: number
          project_id: string
          rate_id: string
          transport_amount: number
          travel_amount: number
          worked_on: string
        }
        Insert: {
          company_id: string
          employee_id: string
          expense_id: string
          id?: string
          meal_amount: number
          project_id: string
          rate_id: string
          transport_amount: number
          travel_amount: number
          worked_on: string
        }
        Update: {
          company_id?: string
          employee_id?: string
          expense_id?: string
          id?: string
          meal_amount?: number
          project_id?: string
          rate_id?: string
          transport_amount?: number
          travel_amount?: number
          worked_on?: string
        }
        Relationships: [
          {
            foreignKeyName: "allowance_entries_company_id_employee_id_fkey"
            columns: ["company_id", "employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "allowance_entries_company_id_expense_id_fkey"
            columns: ["company_id", "expense_id"]
            isOneToOne: false
            referencedRelation: "expenses"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "allowance_entries_company_id_project_id_fkey"
            columns: ["company_id", "project_id"]
            isOneToOne: false
            referencedRelation: "project_disbursements"
            referencedColumns: ["company_id", "project_id"]
          },
          {
            foreignKeyName: "allowance_entries_company_id_project_id_fkey"
            columns: ["company_id", "project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "allowance_entries_company_id_rate_id_fkey"
            columns: ["company_id", "rate_id"]
            isOneToOne: false
            referencedRelation: "allowance_rates"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      allowance_rates: {
        Row: {
          company_id: string
          effective_from: string
          id: string
          meal: number
          reference: string
          transport: number
          travel: number
          zone: number
        }
        Insert: {
          company_id: string
          effective_from: string
          id?: string
          meal: number
          reference?: string
          transport: number
          travel: number
          zone: number
        }
        Update: {
          company_id?: string
          effective_from?: string
          id?: string
          meal?: number
          reference?: string
          transport?: number
          travel?: number
          zone?: number
        }
        Relationships: [
          {
            foreignKeyName: "allowance_rates_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      bank_accounts: {
        Row: {
          company_id: string
          id: string
          name: string
          opening_balance: number
          opening_date: string
        }
        Insert: {
          company_id: string
          id?: string
          name: string
          opening_balance?: number
          opening_date: string
        }
        Update: {
          company_id?: string
          id?: string
          name?: string
          opening_balance?: number
          opening_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "bank_accounts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      bank_matches: {
        Row: {
          amount_ttc: number
          company_id: string
          corrects_id: string | null
          created_at: string
          expense_id: string | null
          id: string
          invoice_id: string | null
          reason: string | null
          receipt_id: string | null
          request_key: string
          transaction_id: string
          voided_receipt_id: string | null
        }
        Insert: {
          amount_ttc: number
          company_id: string
          corrects_id?: string | null
          created_at?: string
          expense_id?: string | null
          id?: string
          invoice_id?: string | null
          reason?: string | null
          receipt_id?: string | null
          request_key: string
          transaction_id: string
          voided_receipt_id?: string | null
        }
        Update: {
          amount_ttc?: number
          company_id?: string
          corrects_id?: string | null
          created_at?: string
          expense_id?: string | null
          id?: string
          invoice_id?: string | null
          reason?: string | null
          receipt_id?: string | null
          request_key?: string
          transaction_id?: string
          voided_receipt_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bank_matches_company_id_expense_id_fkey"
            columns: ["company_id", "expense_id"]
            isOneToOne: false
            referencedRelation: "expenses"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "bank_matches_company_id_invoice_id_fkey"
            columns: ["company_id", "invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "bank_matches_company_id_transaction_id_fkey"
            columns: ["company_id", "transaction_id"]
            isOneToOne: false
            referencedRelation: "bank_transactions"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "bank_matches_receipt_id_fkey"
            columns: ["receipt_id"]
            isOneToOne: false
            referencedRelation: "invoice_receipts"
            referencedColumns: ["id"]
          },
        ]
      }
      bank_transactions: {
        Row: {
          account_id: string
          amount_ttc: number
          booked_on: string
          company_id: string
          created_at: string
          external_key: string
          id: string
          label: string
        }
        Insert: {
          account_id: string
          amount_ttc: number
          booked_on: string
          company_id: string
          created_at?: string
          external_key: string
          id?: string
          label: string
        }
        Update: {
          account_id?: string
          amount_ttc?: number
          booked_on?: string
          company_id?: string
          created_at?: string
          external_key?: string
          id?: string
          label?: string
        }
        Relationships: [
          {
            foreignKeyName: "bank_transactions_company_id_account_id_fkey"
            columns: ["company_id", "account_id"]
            isOneToOne: false
            referencedRelation: "bank_accounts"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      client_portal_links: {
        Row: {
          client_id: string | null
          company_id: string
          created_at: string
          expires_at: string
          id: string
          project_id: string
          revoked_at: string | null
          token_hash: string
        }
        Insert: {
          client_id?: string | null
          company_id: string
          created_at?: string
          expires_at: string
          id?: string
          project_id: string
          revoked_at?: string | null
          token_hash: string
        }
        Update: {
          client_id?: string | null
          company_id?: string
          created_at?: string
          expires_at?: string
          id?: string
          project_id?: string
          revoked_at?: string | null
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_portal_links_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_portal_links_project_id_company_id_fkey"
            columns: ["project_id", "company_id"]
            isOneToOne: false
            referencedRelation: "project_disbursements"
            referencedColumns: ["project_id", "company_id"]
          },
          {
            foreignKeyName: "client_portal_links_project_id_company_id_fkey"
            columns: ["project_id", "company_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "company_id"]
          },
        ]
      }
      clients: {
        Row: {
          address: string
          city: string
          client_type: string
          company_id: string
          created_at: string
          credit_limit_ttc: number | null
          email: string
          first_name: string
          id: string
          material_markup: number
          name: string
          notes: string
          phone: string
          siret: string
          vip: boolean
        }
        Insert: {
          address?: string
          city?: string
          client_type?: string
          company_id: string
          created_at?: string
          credit_limit_ttc?: number | null
          email?: string
          first_name?: string
          id?: string
          material_markup?: number
          name: string
          notes?: string
          phone?: string
          siret?: string
          vip?: boolean
        }
        Update: {
          address?: string
          city?: string
          client_type?: string
          company_id?: string
          created_at?: string
          credit_limit_ttc?: number | null
          email?: string
          first_name?: string
          id?: string
          material_markup?: number
          name?: string
          notes?: string
          phone?: string
          siret?: string
          vip?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "clients_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      companies: {
        Row: {
          acre: boolean
          auto_reminders: boolean
          address: string
          bank_balance: number
          bank_name: string
          cfe_provision_rate: number
          liberatory_rate: number
          liberatory_tax: boolean
          logo_data: string | null
          bic: string
          created_at: string
          decennale_insurer: string
          decennale_policy: string
          email: string
          iban: string
          id: string
          late_payment_rate: number
          material_markup: number
          name: string
          onboarding_complete: boolean
          owner_id: string
          phone: string
          qualibat_number: string
          rc_pro_policy: string
          reminder_templates: Json
          reply_to_email: string
          safety_cushion: number
          sender_email_requested: string
          sender_name: string
          siret: string
          subscription_status: string
          tax_regime: string
          tva_number: string
          tva_rate: number
          tva_regime: string
          urssaf_rate: number
          trades: string
          legal_form: string
          rcs: string
          insurance_zone: string
          retention_rate: number
          payment_delay_days: number
          deposit_rate: number
          recovery_indemnity: number
          franchise_mention: string
          reverse_charge_mention: string
          tva_regime_since: string | null
          tva_periodicity: string | null
          tva_due_day: number | null
          trade_keys: string[]
          has_employees: boolean | null
          micro_activity: string | null
          micro_services_share: number | null
          dirigeant_status: string
          dirigeant_pay: string
          trades_confirmed_at: string | null
          profile_locked_at: string | null
          profile_locked_by: string | null
          sender_locked_at: string | null
          sender_locked_by: string | null
          einvoice_dgfip_activated_at: string | null
          einvoice_sendable_from: string | null
          einvoice_enterprise_size: string | null
          einvoice_naf_code: string | null
          einvoice_type_operation: string | null
          status_confirmed_at: string | null
          variable_outflow_30: number
          variable_outflow_60: number
          variable_outflow_90: number
          plan: string | null
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          plan_since: string | null
          commitment_ends_on: string | null
          setup_help_requested_at: string | null
          trial_ends_on: string
        }
        Insert: {
          acre?: boolean
          auto_reminders?: boolean
          address?: string
          bank_balance?: number
          bank_name?: string
          cfe_provision_rate?: number
          liberatory_rate?: number
          liberatory_tax?: boolean
          logo_data?: string | null
          bic?: string
          created_at?: string
          decennale_insurer?: string
          decennale_policy?: string
          email?: string
          iban?: string
          id?: string
          late_payment_rate?: number
          material_markup?: number
          name: string
          onboarding_complete?: boolean
          owner_id?: string
          phone?: string
          qualibat_number?: string
          rc_pro_policy?: string
          reminder_templates?: Json
          reply_to_email?: string
          safety_cushion?: number
          sender_email_requested?: string
          sender_name?: string
          siret?: string
          subscription_status?: string
          tax_regime?: string
          tva_number?: string
          tva_rate?: number
          tva_regime?: string
          urssaf_rate?: number
          trades?: string
          legal_form?: string
          rcs?: string
          insurance_zone?: string
          retention_rate?: number
          payment_delay_days?: number
          deposit_rate?: number
          recovery_indemnity?: number
          franchise_mention?: string
          reverse_charge_mention?: string
          tva_regime_since?: string | null
          tva_periodicity?: string | null
          tva_due_day?: number | null
          trade_keys?: string[]
          has_employees?: boolean | null
          micro_activity?: string | null
          micro_services_share?: number | null
          dirigeant_status?: string
          dirigeant_pay?: string
          trades_confirmed_at?: string | null
          profile_locked_at?: string | null
          profile_locked_by?: string | null
          sender_locked_at?: string | null
          sender_locked_by?: string | null
          einvoice_dgfip_activated_at?: string | null
          einvoice_sendable_from?: string | null
          einvoice_enterprise_size?: string | null
          einvoice_naf_code?: string | null
          einvoice_type_operation?: string | null
          status_confirmed_at?: string | null
          variable_outflow_30?: number
          variable_outflow_60?: number
          variable_outflow_90?: number
          plan?: string | null
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          plan_since?: string | null
          commitment_ends_on?: string | null
          setup_help_requested_at?: string | null
          trial_ends_on?: string
        }
        Update: {
          acre?: boolean
          auto_reminders?: boolean
          address?: string
          bank_balance?: number
          bank_name?: string
          cfe_provision_rate?: number
          liberatory_rate?: number
          liberatory_tax?: boolean
          logo_data?: string | null
          bic?: string
          created_at?: string
          decennale_insurer?: string
          decennale_policy?: string
          email?: string
          iban?: string
          id?: string
          late_payment_rate?: number
          material_markup?: number
          name?: string
          onboarding_complete?: boolean
          owner_id?: string
          phone?: string
          qualibat_number?: string
          rc_pro_policy?: string
          reminder_templates?: Json
          reply_to_email?: string
          safety_cushion?: number
          sender_email_requested?: string
          sender_name?: string
          siret?: string
          subscription_status?: string
          tax_regime?: string
          tva_number?: string
          tva_rate?: number
          tva_regime?: string
          urssaf_rate?: number
          trades?: string
          legal_form?: string
          rcs?: string
          insurance_zone?: string
          retention_rate?: number
          payment_delay_days?: number
          deposit_rate?: number
          recovery_indemnity?: number
          franchise_mention?: string
          reverse_charge_mention?: string
          tva_regime_since?: string | null
          tva_periodicity?: string | null
          tva_due_day?: number | null
          trade_keys?: string[]
          has_employees?: boolean | null
          micro_activity?: string | null
          micro_services_share?: number | null
          dirigeant_status?: string
          dirigeant_pay?: string
          trades_confirmed_at?: string | null
          profile_locked_at?: string | null
          profile_locked_by?: string | null
          sender_locked_at?: string | null
          sender_locked_by?: string | null
          einvoice_dgfip_activated_at?: string | null
          einvoice_sendable_from?: string | null
          einvoice_enterprise_size?: string | null
          einvoice_naf_code?: string | null
          einvoice_type_operation?: string | null
          status_confirmed_at?: string | null
          variable_outflow_30?: number
          variable_outflow_60?: number
          variable_outflow_90?: number
          plan?: string | null
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          plan_since?: string | null
          commitment_ends_on?: string | null
          setup_help_requested_at?: string | null
          trial_ends_on?: string
        }
        Relationships: []
      }
      company_members: {
        Row: {
          company_id: string
          id: string
          permissions: string[]
          role: string
          user_id: string
        }
        Insert: {
          company_id: string
          id?: string
          permissions?: string[]
          role?: string
          user_id: string
        }
        Update: {
          company_id?: string
          id?: string
          permissions?: string[]
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_members_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      company_trades: {
        Row: {
          company_id: string
          id: string
          name: string
          budget_ht: number
          code: string
          notes: string
          trade_key: string
          description: string
          pricing_unit: string
          sell_rate_ht: number
          cost_rate_ht: number
          overhead_pct: number
          target_margin_pct: number
          budget_materials_ht: number
          budget_labour_ht: number
          budget_subcontract_ht: number
          budget_hours: number
          revenue_target_ht: number
          vat_rate: number | null
          reverse_charge: boolean
          subcontract_share_pct: number
          supplies_share_pct: number
          micro_category: string
          decennale_covered: string
          qualification: string
          revenue_account: string
          lead_employee_id: string | null
        }
        Insert: {
          company_id: string
          id?: string
          name: string
          budget_ht?: number
          code?: string
          notes?: string
          trade_key?: string
          description?: string
          pricing_unit?: string
          sell_rate_ht?: number
          cost_rate_ht?: number
          overhead_pct?: number
          target_margin_pct?: number
          budget_materials_ht?: number
          budget_labour_ht?: number
          budget_subcontract_ht?: number
          budget_hours?: number
          revenue_target_ht?: number
          vat_rate?: number | null
          reverse_charge?: boolean
          subcontract_share_pct?: number
          supplies_share_pct?: number
          micro_category?: string
          decennale_covered?: string
          qualification?: string
          revenue_account?: string
          lead_employee_id?: string | null
        }
        Update: {
          company_id?: string
          id?: string
          name?: string
          budget_ht?: number
          code?: string
          notes?: string
          trade_key?: string
          description?: string
          pricing_unit?: string
          sell_rate_ht?: number
          cost_rate_ht?: number
          overhead_pct?: number
          target_margin_pct?: number
          budget_materials_ht?: number
          budget_labour_ht?: number
          budget_subcontract_ht?: number
          budget_hours?: number
          revenue_target_ht?: number
          vat_rate?: number | null
          reverse_charge?: boolean
          subcontract_share_pct?: number
          supplies_share_pct?: number
          micro_category?: string
          decennale_covered?: string
          qualification?: string
          revenue_account?: string
          lead_employee_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "company_trades_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      employees: {
        Row: {
          amount_ht: number
          category: string
          company_id: string
          created_at: string
          details: Json
          due_date: string | null
          employer_rate: number
          entry_date: string
          id: string
          name: string
          notes: string
          pay_mode: string
          pay_rate: number
          project_id: string | null
          quantity: number
          status: string
          user_id: string | null
        }
        Insert: {
          amount_ht?: number
          category?: string
          company_id: string
          created_at?: string
          details?: Json
          due_date?: string | null
          employer_rate?: number
          entry_date?: string
          id?: string
          name: string
          notes?: string
          pay_mode?: string
          pay_rate?: number
          project_id?: string | null
          quantity?: number
          status?: string
          user_id?: string | null
        }
        Update: {
          amount_ht?: number
          category?: string
          company_id?: string
          created_at?: string
          details?: Json
          due_date?: string | null
          employer_rate?: number
          entry_date?: string
          id?: string
          name?: string
          notes?: string
          pay_mode?: string
          pay_rate?: number
          project_id?: string | null
          quantity?: number
          status?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employees_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employees_company_id_project_id_fkey"
            columns: ["company_id", "project_id"]
            isOneToOne: false
            referencedRelation: "project_disbursements"
            referencedColumns: ["company_id", "project_id"]
          },
          {
            foreignKeyName: "employees_company_id_project_id_fkey"
            columns: ["company_id", "project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      equipment: {
        Row: {
          amount_ht: number
          category: string
          company_id: string
          created_at: string
          details: Json
          due_date: string | null
          entry_date: string
          id: string
          name: string
          notes: string
          project_id: string | null
          quantity: number
          status: string
        }
        Insert: {
          amount_ht?: number
          category?: string
          company_id: string
          created_at?: string
          details?: Json
          due_date?: string | null
          entry_date?: string
          id?: string
          name: string
          notes?: string
          project_id?: string | null
          quantity?: number
          status?: string
        }
        Update: {
          amount_ht?: number
          category?: string
          company_id?: string
          created_at?: string
          details?: Json
          due_date?: string | null
          entry_date?: string
          id?: string
          name?: string
          notes?: string
          project_id?: string | null
          quantity?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "equipment_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "equipment_company_id_project_id_fkey"
            columns: ["company_id", "project_id"]
            isOneToOne: false
            referencedRelation: "project_disbursements"
            referencedColumns: ["company_id", "project_id"]
          },
          {
            foreignKeyName: "equipment_company_id_project_id_fkey"
            columns: ["company_id", "project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      expenses: {
        Row: {
          amount_ht: number
          category: string
          company_id: string
          created_at: string
          document_path: string | null
          id: string
          name: string
          notes: string
          project_id: string | null
          spent_on: string
          supplier: string
          timesheet_id: string | null
          tva_rate: number
        }
        Insert: {
          amount_ht?: number
          category?: string
          company_id: string
          created_at?: string
          document_path?: string | null
          id?: string
          name: string
          notes?: string
          project_id?: string | null
          spent_on?: string
          supplier?: string
          timesheet_id?: string | null
          tva_rate?: number
        }
        Update: {
          amount_ht?: number
          category?: string
          company_id?: string
          created_at?: string
          document_path?: string | null
          id?: string
          name?: string
          notes?: string
          project_id?: string | null
          spent_on?: string
          supplier?: string
          timesheet_id?: string | null
          tva_rate?: number
        }
        Relationships: [
          {
            foreignKeyName: "expenses_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_company_id_project_id_fkey"
            columns: ["company_id", "project_id"]
            isOneToOne: false
            referencedRelation: "project_disbursements"
            referencedColumns: ["company_id", "project_id"]
          },
          {
            foreignKeyName: "expenses_company_id_project_id_fkey"
            columns: ["company_id", "project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "expenses_timesheet_company_fkey"
            columns: ["company_id", "timesheet_id"]
            isOneToOne: false
            referencedRelation: "timesheets"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      fiscal_rules: {
        Row: {
          key: string
          label: string
          source: string
          unit: string
          valid_from: string
          valid_to: string | null
          value: number
        }
        Insert: {
          key: string
          label: string
          source: string
          unit?: string
          valid_from: string
          valid_to?: string | null
          value: number
        }
        Update: {
          key?: string
          label?: string
          source?: string
          unit?: string
          valid_from?: string
          valid_to?: string | null
          value?: number
        }
        Relationships: []
      }
      fiscal_declarations: {
        Row: {
          company_id: string
          contribution_rate: number
          created_at: string
          id: string
          month: string
          status: string
        }
        Insert: {
          company_id: string
          contribution_rate: number
          created_at?: string
          id?: string
          month: string
          status?: string
        }
        Update: {
          company_id?: string
          contribution_rate?: number
          created_at?: string
          id?: string
          month?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "fiscal_declarations_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory: {
        Row: {
          amount_ht: number
          category: string
          company_id: string
          created_at: string
          details: Json
          due_date: string | null
          entry_date: string
          id: string
          name: string
          notes: string
          project_id: string | null
          quantity: number
          status: string
        }
        Insert: {
          amount_ht?: number
          category?: string
          company_id: string
          created_at?: string
          details?: Json
          due_date?: string | null
          entry_date?: string
          id?: string
          name: string
          notes?: string
          project_id?: string | null
          quantity?: number
          status?: string
        }
        Update: {
          amount_ht?: number
          category?: string
          company_id?: string
          created_at?: string
          details?: Json
          due_date?: string | null
          entry_date?: string
          id?: string
          name?: string
          notes?: string
          project_id?: string | null
          quantity?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_company_id_project_id_fkey"
            columns: ["company_id", "project_id"]
            isOneToOne: false
            referencedRelation: "project_disbursements"
            referencedColumns: ["company_id", "project_id"]
          },
          {
            foreignKeyName: "inventory_company_id_project_id_fkey"
            columns: ["company_id", "project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      invoice_lots: {
        Row: {
          amount_ht: number
          category: string
          company_id: string
          created_at: string
          details: Json
          due_date: string | null
          entry_date: string
          id: string
          name: string
          notes: string
          project_id: string | null
          quantity: number
          status: string
        }
        Insert: {
          amount_ht?: number
          category?: string
          company_id: string
          created_at?: string
          details?: Json
          due_date?: string | null
          entry_date?: string
          id?: string
          name: string
          notes?: string
          project_id?: string | null
          quantity?: number
          status?: string
        }
        Update: {
          amount_ht?: number
          category?: string
          company_id?: string
          created_at?: string
          details?: Json
          due_date?: string | null
          entry_date?: string
          id?: string
          name?: string
          notes?: string
          project_id?: string | null
          quantity?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoice_lots_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_lots_company_id_project_id_fkey"
            columns: ["company_id", "project_id"]
            isOneToOne: false
            referencedRelation: "project_disbursements"
            referencedColumns: ["company_id", "project_id"]
          },
          {
            foreignKeyName: "invoice_lots_company_id_project_id_fkey"
            columns: ["company_id", "project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      invoice_receipts: {
        Row: {
          amount_ht: number
          amount_ttc: number
          company_id: string
          created_at: string
          id: string
          invoice_id: string
          received_on: string
        }
        Insert: {
          amount_ht: number
          amount_ttc: number
          company_id: string
          created_at?: string
          id?: string
          invoice_id: string
          received_on: string
        }
        Update: {
          amount_ht?: number
          amount_ttc?: number
          company_id?: string
          created_at?: string
          id?: string
          invoice_id?: string
          received_on?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoice_receipts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_receipts_company_id_invoice_id_fkey"
            columns: ["company_id", "invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      invoices: {
        Row: {
          advance_ht: number
          chorus_service: string
          credit_for_invoice_id: string | null
          credit_reason: string
          client_id: string | null
          company_id: string
          created_at: string
          due_date: string | null
          id: string
          issue_date: string | null
          kind: string
          late_payment_rate: number
          lines: Json
          name: string
          notes: string
          number: string
          order_reference: string
          payable_ttc: number
          portal_payment_url: string
          portal_visible: boolean
          previous_ht: number
          project_id: string | null
          prorata_rate: number
          quote_id: string | null
          release_date: string | null
          retention_rate: number
          status: string
          tax_mention: string
          total_ht: number
          total_ttc: number
          transmission_status: string
          tva_rate: number
          vat_amount: number
        }
        Insert: {
          advance_ht?: number
          chorus_service?: string
          credit_for_invoice_id?: string | null
          credit_reason?: string
          client_id?: string | null
          company_id: string
          created_at?: string
          due_date?: string | null
          id?: string
          issue_date?: string | null
          kind?: string
          late_payment_rate?: number
          lines?: Json
          name: string
          notes?: string
          number: string
          order_reference?: string
          payable_ttc?: number
          portal_payment_url?: string
          portal_visible?: boolean
          previous_ht?: number
          project_id?: string | null
          prorata_rate?: number
          quote_id?: string | null
          release_date?: string | null
          retention_rate?: number
          status?: string
          tax_mention?: string
          total_ht?: number
          total_ttc?: number
          transmission_status?: string
          tva_rate?: number
          vat_amount?: number
        }
        Update: {
          advance_ht?: number
          chorus_service?: string
          credit_for_invoice_id?: string | null
          credit_reason?: string
          client_id?: string | null
          company_id?: string
          created_at?: string
          due_date?: string | null
          id?: string
          issue_date?: string | null
          kind?: string
          late_payment_rate?: number
          lines?: Json
          name?: string
          notes?: string
          number?: string
          order_reference?: string
          payable_ttc?: number
          portal_payment_url?: string
          portal_visible?: boolean
          previous_ht?: number
          project_id?: string | null
          prorata_rate?: number
          quote_id?: string | null
          release_date?: string | null
          retention_rate?: number
          status?: string
          tax_mention?: string
          total_ht?: number
          total_ttc?: number
          transmission_status?: string
          tva_rate?: number
          vat_amount?: number
        }
        Relationships: [
          {
            foreignKeyName: "invoices_company_id_client_id_fkey"
            columns: ["company_id", "client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "invoices_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_company_id_project_id_fkey"
            columns: ["company_id", "project_id"]
            isOneToOne: false
            referencedRelation: "project_disbursements"
            referencedColumns: ["company_id", "project_id"]
          },
          {
            foreignKeyName: "invoices_company_id_project_id_fkey"
            columns: ["company_id", "project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "invoices_company_id_quote_id_fkey"
            columns: ["company_id", "quote_id"]
            isOneToOne: false
            referencedRelation: "quotes"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      projects: {
        Row: {
          accepted_quote_id: string | null
          assigned_employee_id: string | null
          assigned_team_id: string | null
          address: string
          budget_accepted_at: string | null
          budget_ht: number
          client_id: string | null
          code: string
          company_id: string
          conductor_id: string | null
          created_at: string
          end_date: string | null
          id: string
          name: string
          notes: string
          planned_cost: number
          progress: number
          start_date: string | null
          status: string
          target_margin: number
        }
        Insert: {
          accepted_quote_id?: string | null
          assigned_employee_id?: string | null
          assigned_team_id?: string | null
          address?: string
          budget_accepted_at?: string | null
          budget_ht?: number
          client_id?: string | null
          code: string
          company_id: string
          conductor_id?: string | null
          created_at?: string
          end_date?: string | null
          id?: string
          name: string
          notes?: string
          planned_cost?: number
          progress?: number
          start_date?: string | null
          status?: string
          target_margin?: number
        }
        Update: {
          accepted_quote_id?: string | null
          assigned_employee_id?: string | null
          assigned_team_id?: string | null
          address?: string
          budget_accepted_at?: string | null
          budget_ht?: number
          client_id?: string | null
          code?: string
          company_id?: string
          conductor_id?: string | null
          created_at?: string
          end_date?: string | null
          id?: string
          name?: string
          notes?: string
          planned_cost?: number
          progress?: number
          start_date?: string | null
          status?: string
          target_margin?: number
        }
        Relationships: [
          {
            foreignKeyName: "projects_accepted_quote_company_fkey"
            columns: ["company_id", "accepted_quote_id"]
            isOneToOne: false
            referencedRelation: "quotes"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "projects_company_id_client_id_fkey"
            columns: ["company_id", "client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "projects_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      quote_lots: {
        Row: {
          amount_ht: number
          category: string
          company_id: string
          created_at: string
          details: Json
          due_date: string | null
          entry_date: string
          id: string
          name: string
          notes: string
          project_id: string | null
          quantity: number
          status: string
        }
        Insert: {
          amount_ht?: number
          category?: string
          company_id: string
          created_at?: string
          details?: Json
          due_date?: string | null
          entry_date?: string
          id?: string
          name: string
          notes?: string
          project_id?: string | null
          quantity?: number
          status?: string
        }
        Update: {
          amount_ht?: number
          category?: string
          company_id?: string
          created_at?: string
          details?: Json
          due_date?: string | null
          entry_date?: string
          id?: string
          name?: string
          notes?: string
          project_id?: string | null
          quantity?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "quote_lots_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quote_lots_company_id_project_id_fkey"
            columns: ["company_id", "project_id"]
            isOneToOne: false
            referencedRelation: "project_disbursements"
            referencedColumns: ["company_id", "project_id"]
          },
          {
            foreignKeyName: "quote_lots_company_id_project_id_fkey"
            columns: ["company_id", "project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      quotes: {
        Row: {
          client_id: string | null
          company_id: string
          created_at: string
          id: string
          kind: string
          parent_quote_id: string | null
          delay_days: number
          lines: Json
          name: string
          notes: string
          number: string
          planned_cost: number
          project_id: string | null
          source_id: string | null
          status: string
          total_ht: number
          version: number
        }
        Insert: {
          client_id?: string | null
          company_id: string
          created_at?: string
          id?: string
          kind?: string
          parent_quote_id?: string | null
          delay_days?: number
          lines?: Json
          name: string
          notes?: string
          number: string
          planned_cost?: number
          project_id?: string | null
          source_id?: string | null
          status?: string
          total_ht?: number
          version?: number
        }
        Update: {
          client_id?: string | null
          company_id?: string
          created_at?: string
          id?: string
          kind?: string
          parent_quote_id?: string | null
          delay_days?: number
          lines?: Json
          name?: string
          notes?: string
          number?: string
          planned_cost?: number
          project_id?: string | null
          source_id?: string | null
          status?: string
          total_ht?: number
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "quotes_company_id_client_id_fkey"
            columns: ["company_id", "client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "quotes_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotes_company_id_project_id_fkey"
            columns: ["company_id", "project_id"]
            isOneToOne: false
            referencedRelation: "project_disbursements"
            referencedColumns: ["company_id", "project_id"]
          },
          {
            foreignKeyName: "quotes_company_id_project_id_fkey"
            columns: ["company_id", "project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      recurring_charges: {
        Row: {
          active: boolean
          company_id: string
          created_at: string
          id: string
          label: string
          monthly_amount: number
        }
        Insert: {
          active?: boolean
          company_id: string
          created_at?: string
          id?: string
          label: string
          monthly_amount?: number
        }
        Update: {
          active?: boolean
          company_id?: string
          created_at?: string
          id?: string
          label?: string
          monthly_amount?: number
        }
        Relationships: [
          {
            foreignKeyName: "recurring_charges_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      stripe_events: {
        Row: { id: string; received_at: string; type: string }
        Insert: { id: string; received_at?: string; type: string }
        Update: { id?: string; received_at?: string; type?: string }
        Relationships: []
      }
      reminders: {
        Row: {
          amount_ht: number
          category: string
          company_id: string
          created_at: string
          details: Json
          due_date: string | null
          entry_date: string
          id: string
          name: string
          notes: string
          project_id: string | null
          quantity: number
          status: string
        }
        Insert: {
          amount_ht?: number
          category?: string
          company_id: string
          created_at?: string
          details?: Json
          due_date?: string | null
          entry_date?: string
          id?: string
          name: string
          notes?: string
          project_id?: string | null
          quantity?: number
          status?: string
        }
        Update: {
          amount_ht?: number
          category?: string
          company_id?: string
          created_at?: string
          details?: Json
          due_date?: string | null
          entry_date?: string
          id?: string
          name?: string
          notes?: string
          project_id?: string | null
          quantity?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "reminders_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reminders_company_id_project_id_fkey"
            columns: ["company_id", "project_id"]
            isOneToOne: false
            referencedRelation: "project_disbursements"
            referencedColumns: ["company_id", "project_id"]
          },
          {
            foreignKeyName: "reminders_company_id_project_id_fkey"
            columns: ["company_id", "project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      safety_duerp: {
        Row: {
          amount_ht: number
          category: string
          company_id: string
          created_at: string
          details: Json
          due_date: string | null
          entry_date: string
          id: string
          name: string
          notes: string
          project_id: string | null
          quantity: number
          status: string
        }
        Insert: {
          amount_ht?: number
          category?: string
          company_id: string
          created_at?: string
          details?: Json
          due_date?: string | null
          entry_date?: string
          id?: string
          name: string
          notes?: string
          project_id?: string | null
          quantity?: number
          status?: string
        }
        Update: {
          amount_ht?: number
          category?: string
          company_id?: string
          created_at?: string
          details?: Json
          due_date?: string | null
          entry_date?: string
          id?: string
          name?: string
          notes?: string
          project_id?: string | null
          quantity?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "safety_duerp_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "safety_duerp_company_id_project_id_fkey"
            columns: ["company_id", "project_id"]
            isOneToOne: false
            referencedRelation: "project_disbursements"
            referencedColumns: ["company_id", "project_id"]
          },
          {
            foreignKeyName: "safety_duerp_company_id_project_id_fkey"
            columns: ["company_id", "project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      safety_fds: {
        Row: {
          amount_ht: number
          category: string
          company_id: string
          created_at: string
          details: Json
          due_date: string | null
          entry_date: string
          id: string
          name: string
          notes: string
          project_id: string | null
          quantity: number
          status: string
        }
        Insert: {
          amount_ht?: number
          category?: string
          company_id: string
          created_at?: string
          details?: Json
          due_date?: string | null
          entry_date?: string
          id?: string
          name: string
          notes?: string
          project_id?: string | null
          quantity?: number
          status?: string
        }
        Update: {
          amount_ht?: number
          category?: string
          company_id?: string
          created_at?: string
          details?: Json
          due_date?: string | null
          entry_date?: string
          id?: string
          name?: string
          notes?: string
          project_id?: string | null
          quantity?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "safety_fds_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "safety_fds_company_id_project_id_fkey"
            columns: ["company_id", "project_id"]
            isOneToOne: false
            referencedRelation: "project_disbursements"
            referencedColumns: ["company_id", "project_id"]
          },
          {
            foreignKeyName: "safety_fds_company_id_project_id_fkey"
            columns: ["company_id", "project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      signature_dossiers: {
        Row: {
          company_id: string
          consent: string | null
          created_at: string
          document_hash: string | null
          document_path: string | null
          drive_status: string
          evidence: Json
          id: string
          invoice_id: string | null
          name: string
          quote_id: string | null
          signed_at: string | null
          signed_hash: string | null
          signed_path: string | null
          signer_name: string | null
          status: string
        }
        Insert: {
          company_id: string
          consent?: string | null
          created_at?: string
          document_hash?: string | null
          document_path?: string | null
          drive_status?: string
          evidence?: Json
          id?: string
          invoice_id?: string | null
          name: string
          quote_id?: string | null
          signed_at?: string | null
          signed_hash?: string | null
          signed_path?: string | null
          signer_name?: string | null
          status?: string
        }
        Update: {
          company_id?: string
          consent?: string | null
          created_at?: string
          document_hash?: string | null
          document_path?: string | null
          drive_status?: string
          evidence?: Json
          id?: string
          invoice_id?: string | null
          name?: string
          quote_id?: string | null
          signed_at?: string | null
          signed_hash?: string | null
          signed_path?: string | null
          signer_name?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "signature_dossiers_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "signature_dossiers_company_id_invoice_id_fkey"
            columns: ["company_id", "invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "signature_dossiers_company_id_quote_id_fkey"
            columns: ["company_id", "quote_id"]
            isOneToOne: false
            referencedRelation: "quotes"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      site_log_photos: {
        Row: {
          caption: string
          company_id: string
          created_at: string
          id: string
          object_path: string
          project_id: string
          shared: boolean
          site_log_id: string
        }
        Insert: {
          caption?: string
          company_id: string
          created_at?: string
          id?: string
          object_path: string
          project_id: string
          shared?: boolean
          site_log_id: string
        }
        Update: {
          caption?: string
          company_id?: string
          created_at?: string
          id?: string
          object_path?: string
          project_id?: string
          shared?: boolean
          site_log_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "site_log_photos_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_log_photos_project_id_company_id_fkey"
            columns: ["project_id", "company_id"]
            isOneToOne: false
            referencedRelation: "project_disbursements"
            referencedColumns: ["project_id", "company_id"]
          },
          {
            foreignKeyName: "site_log_photos_project_id_company_id_fkey"
            columns: ["project_id", "company_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "company_id"]
          },
          {
            foreignKeyName: "site_log_photos_site_log_id_company_id_fkey"
            columns: ["site_log_id", "company_id"]
            isOneToOne: false
            referencedRelation: "site_logs"
            referencedColumns: ["id", "company_id"]
          },
        ]
      }
      site_logs: {
        Row: {
          amount_ht: number
          category: string
          company_id: string
          created_at: string
          details: Json
          due_date: string | null
          entry_date: string
          id: string
          name: string
          notes: string
          project_id: string | null
          quantity: number
          report_source: string
          status: string
        }
        Insert: {
          amount_ht?: number
          category?: string
          company_id: string
          created_at?: string
          details?: Json
          due_date?: string | null
          entry_date?: string
          id?: string
          name: string
          notes?: string
          project_id?: string | null
          quantity?: number
          report_source?: string
          status?: string
        }
        Update: {
          amount_ht?: number
          category?: string
          company_id?: string
          created_at?: string
          details?: Json
          due_date?: string | null
          entry_date?: string
          id?: string
          name?: string
          notes?: string
          project_id?: string | null
          quantity?: number
          report_source?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "site_logs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_logs_company_id_project_id_fkey"
            columns: ["company_id", "project_id"]
            isOneToOne: false
            referencedRelation: "project_disbursements"
            referencedColumns: ["company_id", "project_id"]
          },
          {
            foreignKeyName: "site_logs_company_id_project_id_fkey"
            columns: ["company_id", "project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      stock_movements: {
        Row: {
          amount_ht: number
          category: string
          company_id: string
          created_at: string
          details: Json
          due_date: string | null
          entry_date: string
          id: string
          inventory_id: string | null
          movement_key: string | null
          name: string
          notes: string
          project_id: string | null
          quantity: number
          status: string
        }
        Insert: {
          amount_ht?: number
          category?: string
          company_id: string
          created_at?: string
          details?: Json
          due_date?: string | null
          entry_date?: string
          id?: string
          inventory_id?: string | null
          movement_key?: string | null
          name: string
          notes?: string
          project_id?: string | null
          quantity?: number
          status?: string
        }
        Update: {
          amount_ht?: number
          category?: string
          company_id?: string
          created_at?: string
          details?: Json
          due_date?: string | null
          entry_date?: string
          id?: string
          inventory_id?: string | null
          movement_key?: string | null
          name?: string
          notes?: string
          project_id?: string | null
          quantity?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_inventory_company"
            columns: ["company_id", "inventory_id"]
            isOneToOne: false
            referencedRelation: "inventory"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "stock_movements_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_company_id_project_id_fkey"
            columns: ["company_id", "project_id"]
            isOneToOne: false
            referencedRelation: "project_disbursements"
            referencedColumns: ["company_id", "project_id"]
          },
          {
            foreignKeyName: "stock_movements_company_id_project_id_fkey"
            columns: ["company_id", "project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      subcontractors: {
        Row: {
          amount_ht: number
          category: string
          company_id: string
          created_at: string
          details: Json
          due_date: string | null
          entry_date: string
          id: string
          name: string
          notes: string
          project_id: string | null
          quantity: number
          status: string
        }
        Insert: {
          amount_ht?: number
          category?: string
          company_id: string
          created_at?: string
          details?: Json
          due_date?: string | null
          entry_date?: string
          id?: string
          name: string
          notes?: string
          project_id?: string | null
          quantity?: number
          status?: string
        }
        Update: {
          amount_ht?: number
          category?: string
          company_id?: string
          created_at?: string
          details?: Json
          due_date?: string | null
          entry_date?: string
          id?: string
          name?: string
          notes?: string
          project_id?: string | null
          quantity?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "subcontractors_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subcontractors_company_id_project_id_fkey"
            columns: ["company_id", "project_id"]
            isOneToOne: false
            referencedRelation: "project_disbursements"
            referencedColumns: ["company_id", "project_id"]
          },
          {
            foreignKeyName: "subcontractors_company_id_project_id_fkey"
            columns: ["company_id", "project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      supplier_rebates: {
        Row: {
          amount_ht: number
          category: string
          company_id: string
          created_at: string
          details: Json
          due_date: string | null
          entry_date: string
          id: string
          name: string
          notes: string
          project_id: string | null
          quantity: number
          status: string
        }
        Insert: {
          amount_ht?: number
          category?: string
          company_id: string
          created_at?: string
          details?: Json
          due_date?: string | null
          entry_date?: string
          id?: string
          name: string
          notes?: string
          project_id?: string | null
          quantity?: number
          status?: string
        }
        Update: {
          amount_ht?: number
          category?: string
          company_id?: string
          created_at?: string
          details?: Json
          due_date?: string | null
          entry_date?: string
          id?: string
          name?: string
          notes?: string
          project_id?: string | null
          quantity?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "supplier_rebates_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_rebates_company_id_project_id_fkey"
            columns: ["company_id", "project_id"]
            isOneToOne: false
            referencedRelation: "project_disbursements"
            referencedColumns: ["company_id", "project_id"]
          },
          {
            foreignKeyName: "supplier_rebates_company_id_project_id_fkey"
            columns: ["company_id", "project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      timesheets: {
        Row: {
          amount_ht: number
          category: string
          company_id: string
          cost_employer_rate: number | null
          cost_pay_mode: string | null
          cost_pay_rate: number | null
          created_at: string
          days: number
          details: Json
          due_date: string | null
          employee_id: string | null
          entry_date: string
          hours: number
          id: string
          name: string
          notes: string
          payment_status: string
          project_id: string | null
          quantity: number
          status: string
        }
        Insert: {
          amount_ht?: number
          category?: string
          company_id: string
          cost_employer_rate?: number | null
          cost_pay_mode?: string | null
          cost_pay_rate?: number | null
          created_at?: string
          days?: number
          details?: Json
          due_date?: string | null
          employee_id?: string | null
          entry_date?: string
          hours?: number
          id?: string
          name: string
          notes?: string
          payment_status?: string
          project_id?: string | null
          quantity?: number
          status?: string
        }
        Update: {
          amount_ht?: number
          category?: string
          company_id?: string
          cost_employer_rate?: number | null
          cost_pay_mode?: string | null
          cost_pay_rate?: number | null
          created_at?: string
          days?: number
          details?: Json
          due_date?: string | null
          employee_id?: string | null
          entry_date?: string
          hours?: number
          id?: string
          name?: string
          notes?: string
          payment_status?: string
          project_id?: string | null
          quantity?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "timesheet_employee_company"
            columns: ["company_id", "employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "timesheets_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "timesheets_company_id_project_id_fkey"
            columns: ["company_id", "project_id"]
            isOneToOne: false
            referencedRelation: "project_disbursements"
            referencedColumns: ["company_id", "project_id"]
          },
          {
            foreignKeyName: "timesheets_company_id_project_id_fkey"
            columns: ["company_id", "project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      trade_assignments: {
        Row: {
          company_id: string
          id: string
          source_id: string
          source_type: string
          trade_id: string
        }
        Insert: {
          company_id: string
          id?: string
          source_id: string
          source_type: string
          trade_id: string
        }
        Update: {
          company_id?: string
          id?: string
          source_id?: string
          source_type?: string
          trade_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trade_assignments_company_id_trade_id_fkey"
            columns: ["company_id", "trade_id"]
            isOneToOne: false
            referencedRelation: "company_trades"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      vehicles: {
        Row: {
          amount_ht: number
          category: string
          company_id: string
          created_at: string
          details: Json
          due_date: string | null
          entry_date: string
          id: string
          name: string
          notes: string
          project_id: string | null
          quantity: number
          status: string
        }
        Insert: {
          amount_ht?: number
          category?: string
          company_id: string
          created_at?: string
          details?: Json
          due_date?: string | null
          entry_date?: string
          id?: string
          name: string
          notes?: string
          project_id?: string | null
          quantity?: number
          status?: string
        }
        Update: {
          amount_ht?: number
          category?: string
          company_id?: string
          created_at?: string
          details?: Json
          due_date?: string | null
          entry_date?: string
          id?: string
          name?: string
          notes?: string
          project_id?: string | null
          quantity?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicles_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicles_company_id_project_id_fkey"
            columns: ["company_id", "project_id"]
            isOneToOne: false
            referencedRelation: "project_disbursements"
            referencedColumns: ["company_id", "project_id"]
          },
          {
            foreignKeyName: "vehicles_company_id_project_id_fkey"
            columns: ["company_id", "project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      waste_bsdd: {
        Row: {
          amount_ht: number
          category: string
          company_id: string
          created_at: string
          details: Json
          due_date: string | null
          entry_date: string
          id: string
          name: string
          notes: string
          project_id: string | null
          quantity: number
          status: string
        }
        Insert: {
          amount_ht?: number
          category?: string
          company_id: string
          created_at?: string
          details?: Json
          due_date?: string | null
          entry_date?: string
          id?: string
          name: string
          notes?: string
          project_id?: string | null
          quantity?: number
          status?: string
        }
        Update: {
          amount_ht?: number
          category?: string
          company_id?: string
          created_at?: string
          details?: Json
          due_date?: string | null
          entry_date?: string
          id?: string
          name?: string
          notes?: string
          project_id?: string | null
          quantity?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "waste_bsdd_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "waste_bsdd_company_id_project_id_fkey"
            columns: ["company_id", "project_id"]
            isOneToOne: false
            referencedRelation: "project_disbursements"
            referencedColumns: ["company_id", "project_id"]
          },
          {
            foreignKeyName: "waste_bsdd_company_id_project_id_fkey"
            columns: ["company_id", "project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      works: {
        Row: {
          amount_ht: number
          category: string
          company_id: string
          created_at: string
          details: Json
          due_date: string | null
          entry_date: string
          id: string
          name: string
          notes: string
          project_id: string | null
          quantity: number
          status: string
        }
        Insert: {
          amount_ht?: number
          category?: string
          company_id: string
          created_at?: string
          details?: Json
          due_date?: string | null
          entry_date?: string
          id?: string
          name: string
          notes?: string
          project_id?: string | null
          quantity?: number
          status?: string
        }
        Update: {
          amount_ht?: number
          category?: string
          company_id?: string
          created_at?: string
          details?: Json
          due_date?: string | null
          entry_date?: string
          id?: string
          name?: string
          notes?: string
          project_id?: string | null
          quantity?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "works_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "works_company_id_project_id_fkey"
            columns: ["company_id", "project_id"]
            isOneToOne: false
            referencedRelation: "project_disbursements"
            referencedColumns: ["company_id", "project_id"]
          },
          {
            foreignKeyName: "works_company_id_project_id_fkey"
            columns: ["company_id", "project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
    }
    Views: {
      project_cost_events: {
        Row: {
          category: string | null
          company_id: string | null
          cost_ht: number | null
          event_date: string | null
          name: string | null
          project_id: string | null
          source_id: string | null
          source_type: string | null
        }
        Relationships: []
      }
      project_disbursements: {
        Row: {
          budget_ht: number | null
          company_id: string | null
          debourse_sec_ht: number | null
          expense_ht: number | null
          labour_ht: number | null
          name: string | null
          pending_labour_ht: number | null
          planned_cost: number | null
          project_id: string | null
          remaining_budget_ht: number | null
        }
        Relationships: [
          {
            foreignKeyName: "projects_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      trade_profitability: {
        Row: {
          company_id: string | null
          cost_ht: number | null
          margin_ht: number | null
          project_id: string | null
          revenue_ht: number | null
          trade_id: string | null
          trade_name: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      create_credit_note: {
        Args: { _company: string; _invoice: string; _amount_ht?: number | null; _reason?: string }
        Returns: Database["public"]["Tables"]["invoices"]["Row"]
      }
      can_access_company: {
        Args: { _company: string; _resource: string }
        Returns: boolean
      }
      company_document_locked: { Args: { _path: string }; Returns: boolean }
      company_document_path_matches: {
        Args: { _company: string; _path: string }
        Returns: boolean
      }
      configure_portal_invoice: {
        Args: {
          _company: string
          _invoice: string
          _url: string
          _visible: boolean
        }
        Returns: undefined
      }
      document_company_access: { Args: { _path: string }; Returns: boolean }
      is_company_owner: { Args: { _company: string }; Returns: boolean }
      issue_invoice: {
        Args: { _company: string; _invoice: string }
        Returns: {
          advance_ht: number
          chorus_service: string
          client_id: string | null
          company_id: string
          created_at: string
          due_date: string | null
          id: string
          issue_date: string | null
          kind: string
          late_payment_rate: number
          lines: Json
          name: string
          notes: string
          number: string
          order_reference: string
          payable_ttc: number
          portal_payment_url: string
          portal_visible: boolean
          previous_ht: number
          project_id: string | null
          prorata_rate: number
          quote_id: string | null
          release_date: string | null
          retention_rate: number
          status: string
          tax_mention: string
          total_ht: number
          total_ttc: number
          transmission_status: string
          tva_rate: number
          vat_amount: number
        }
        SetofOptions: {
          from: "*"
          to: "invoices"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      read_client_portal: { Args: { _hash: string }; Returns: Json }
      correct_bank_match: {
        Args: { _company: string; _key: string; _match: string; _reason: string }
        Returns: string
      }
      reconcile_bank: {
        Args: {
          _amount?: number
          _company: string
          _expense?: string
          _invoice?: string
          _key?: string
          _transaction: string
        }
        Returns: string
      }
      record_allowance: {
        Args: {
          _company: string
          _date: string
          _employee: string
          _meal: boolean
          _project: string
          _transport: boolean
          _travel: boolean
          _zone: number
        }
        Returns: string
      }
      record_depot_stock_movement: {
        Args: {
          _company: string
          _inventory: string
          _key: string
          _notes: string
          _quantity: number
        }
        Returns: {
          amount_ht: number
          category: string
          company_id: string
          created_at: string
          details: Json
          due_date: string | null
          entry_date: string
          id: string
          inventory_id: string | null
          movement_key: string | null
          name: string
          notes: string
          project_id: string | null
          quantity: number
          status: string
        }
        SetofOptions: {
          from: "*"
          to: "stock_movements"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      record_stock_movement: {
        Args: {
          _company: string
          _inventory: string
          _key: string
          _notes: string
          _project: string
          _quantity: number
        }
        Returns: {
          amount_ht: number
          category: string
          company_id: string
          created_at: string
          details: Json
          due_date: string | null
          entry_date: string
          id: string
          inventory_id: string | null
          movement_key: string | null
          name: string
          notes: string
          project_id: string | null
          quantity: number
          status: string
        }
        SetofOptions: {
          from: "*"
          to: "stock_movements"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      site_photo_access: { Args: { _path: string }; Returns: boolean }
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
