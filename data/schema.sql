-- GRIP: Grievance Root-Cause Intelligence & Repeat-Complaint Prevention
-- Supabase Postgres + pgvector schema

create extension if not exists vector;

-- 1. complaints
create table if not exists complaints (
  id text primary key,
  text_redacted text not null,
  language text not null default 'en',
  category text,
  subcategory text,
  department text not null default 'Urban Administration',
  district text not null,
  block text,
  area_name text,
  grid_cell_id text not null,
  created_at timestamptz not null,
  closed_at timestamptz,
  status text not null default 'open',
  closure_remark text,
  reopened_count integer not null default 0,
  reopened_at timestamptz,
  citizen_hash text not null,
  is_duplicate boolean not null default false,
  duplicate_group_id text,
  is_repeat boolean not null default false,
  repeat_after_closure boolean not null default false,
  prior_complaint_id text references complaints(id) on delete set null,
  cluster_id text,
  embedding vector(384)
);

create index if not exists idx_complaints_district on complaints(district);
create index if not exists idx_complaints_category on complaints(category);
create index if not exists idx_complaints_grid_cell on complaints(grid_cell_id);
create index if not exists idx_complaints_cluster_id on complaints(cluster_id);
create index if not exists idx_complaints_created_at on complaints(created_at);
create index if not exists idx_complaints_cluster_created_dist_cat on complaints(cluster_id, created_at, district, category);
create index if not exists idx_complaints_status on complaints(status);

-- 2. clusters
create table if not exists clusters (
  id text primary key,
  title text not null,
  category text not null,
  department text not null default 'Urban Administration',
  district text not null,
  grid_cell_ids text[] not null default '{}',
  complaint_count integer not null default 0,
  unique_count integer not null default 0,
  reopened_count integer not null default 0,
  repeat_after_closure_count integer not null default 0,
  reopen_rate double precision not null default 0,
  first_seen timestamptz not null,
  last_seen timestamptz not null,
  risk_score double precision not null default 0,
  risk_breakdown jsonb not null default '{}'::jsonb,
  status text not null default 'active'
);

create index if not exists idx_clusters_district on clusters(district);
create index if not exists idx_clusters_category on clusters(category);
create index if not exists idx_clusters_risk_score on clusters(risk_score desc);

-- 3. hypotheses
create table if not exists hypotheses (
  id text primary key,
  cluster_id text not null references clusters(id) on delete cascade,
  label text not null,
  evidence_tags text[] not null default '{}',
  supporting_count integer not null default 0,
  total_count integer not null default 0,
  cited_complaint_ids text[] not null default '{}',
  summary_en text not null,
  summary_hi text not null,
  verify_checklist text[] not null default '{}',
  officer_decision text not null default 'pending' check (officer_decision in ('pending', 'accepted', 'edited', 'rejected')),
  officer_note text,
  decided_at timestamptz
);

create index if not exists idx_hypotheses_cluster_id on hypotheses(cluster_id);
create index if not exists idx_hypotheses_decision on hypotheses(officer_decision);

-- 4. interventions
create table if not exists interventions (
  id text primary key,
  cluster_id text not null references clusters(id) on delete cascade,
  hypothesis_id text references hypotheses(id) on delete set null,
  action text not null,
  owner_unit text not null,
  priority text not null default 'medium',
  due_date date,
  status text not null default 'Proposed' check (status in ('Proposed', 'Approved', 'In Progress', 'Monitoring', 'Closed')),
  created_at timestamptz not null default now(),
  monitoring_start timestamptz,
  outcome text
);

create index if not exists idx_interventions_cluster_id on interventions(cluster_id);
create index if not exists idx_interventions_status on interventions(status);

-- 5. work_log
create table if not exists work_log (
  id bigserial primary key,
  intervention_id text not null references interventions(id) on delete cascade,
  note text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_work_log_intervention_id on work_log(intervention_id);

-- 6. audit_log
create table if not exists audit_log (
  id bigserial primary key,
  actor_role text not null default 'Department Officer, Urban Administration',
  action text not null,
  entity text not null,
  entity_id text not null,
  before jsonb,
  after jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_log_created_at on audit_log(created_at desc);

-- 7. model_metrics
create table if not exists model_metrics (
  id bigserial primary key,
  name text not null,
  value double precision not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- 8. settings
create table if not exists settings (
  key text primary key,
  value text not null
);

insert into settings (key, value) values
  ('similarity_threshold', '0.75'),
  ('duplicate_threshold', '0.92'),
  ('repeat_window_days', '30'),
  ('matching_radius_km', '1.0')
on conflict (key) do nothing;
