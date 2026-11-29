-- Migration: Add AI web research columns to audits table
-- Run this in your Supabase SQL editor

-- Welcome flow columns (may already exist)
alter table audits
  add column if not exists welcome_goals text,
  add column if not exists welcome_challenges text,
  add column if not exists welcome_expectations text,
  add column if not exists welcome_website text,
  add column if not exists welcome_complete boolean default false,
  add column if not exists setup_complete boolean default false,
  add column if not exists report_url text,
  add column if not exists ai_modules jsonb,
  add column if not exists ai_integrations jsonb,
  add column if not exists ai_summary text,
  add column if not exists ai_welcome_analysis jsonb;

-- NEW: AI web research data
alter table audits
  add column if not exists company_city text,
  add column if not exists company_research jsonb,  -- raw research from researchCompany()
  add column if not exists lost_revenue_data jsonb;  -- calculated from calculateLostRevenue()

-- Index for fast lookups
create index if not exists audits_company_name on audits(company_name);
