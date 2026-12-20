create table public.nava_admins (
 user_id uuid primary key references auth.users(id) on delete cascade,
 email text,
 created_at timestamptz not null default now()
);
create table public.nava_app_config (
 id integer primary key default 1 check (id=1),
 config jsonb not null default '{}'::jsonb,
 revision bigint not null default 1,
 updated_at timestamptz not null default now(),
 updated_by uuid references auth.users(id)
);
create table public.nava_conversations (
 user_id uuid not null references auth.users(id) on delete cascade,
 id text not null,
 title text not null default 'گفتگوی جدید',
 payload jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 primary key(user_id,id)
);
create index nava_conversations_updated_idx on public.nava_conversations(user_id,updated_at desc);
create table public.nava_user_settings (
 user_id uuid primary key references auth.users(id) on delete cascade,
 value jsonb not null default '{}'::jsonb,
 updated_at timestamptz not null default now()
);
create table public.nava_events (
 id uuid primary key default gen_random_uuid(),
 trace_id uuid,
 user_id uuid references auth.users(id) on delete set null,
 conversation_id text,
 level text not null default 'info' check(level in ('debug','info','warning','error','critical')),
 event_type text not null,
 stage text,
 provider text,
 model text,
 code text,
 message text,
 metadata jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);
create index nava_events_created_idx on public.nava_events(created_at desc);
create index nava_events_user_idx on public.nava_events(user_id,created_at desc);
create index nava_events_trace_idx on public.nava_events(trace_id);
create table public.nava_admin_audit (
 id uuid primary key default gen_random_uuid(),
 actor_id uuid references auth.users(id) on delete set null,
 action text not null,
 target text,
 metadata jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);
create index nava_admin_audit_created_idx on public.nava_admin_audit(created_at desc);
create table public.nava_secret_refs (
 name text primary key,
 vault_secret_id uuid not null,
 description text,
 updated_at timestamptz not null default now(),
 updated_by uuid references auth.users(id)
);
create table public.nava_usage (
 user_id uuid not null references auth.users(id) on delete cascade,
 bucket text not null,
 window_start timestamptz not null,
 used integer not null default 0,
 primary key(user_id,bucket,window_start)
);
alter table public.nava_admins enable row level security;
alter table public.nava_app_config enable row level security;
alter table public.nava_conversations enable row level security;
alter table public.nava_user_settings enable row level security;
alter table public.nava_events enable row level security;
alter table public.nava_admin_audit enable row level security;
alter table public.nava_secret_refs enable row level security;
alter table public.nava_usage enable row level security;
create policy "Users manage their own conversations" on public.nava_conversations for all to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
create policy "Users manage their own settings" on public.nava_user_settings for all to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
create policy "Users read their own diagnostics" on public.nava_events for select to authenticated using ((select auth.uid())=user_id);
create or replace function public.nava_store_secret(p_name text,p_value text,p_description text default null,p_updated_by uuid default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid;
begin
 if auth.role()<>'service_role' then raise exception 'service_role required'; end if;
 select vault_secret_id into v_id from public.nava_secret_refs where name=p_name;
 if v_id is null then v_id:=vault.create_secret(p_value,p_name,p_description);
 else perform vault.update_secret(v_id,p_value,p_name,p_description); end if;
 insert into public.nava_secret_refs(name,vault_secret_id,description,updated_at,updated_by)
 values(p_name,v_id,p_description,now(),p_updated_by)
 on conflict(name) do update set vault_secret_id=excluded.vault_secret_id,description=excluded.description,updated_at=now(),updated_by=excluded.updated_by;
 return v_id;
end; $$;
create or replace function public.nava_read_secret(p_name text)
returns text language plpgsql security definer set search_path='' as $$
declare v_secret text;
begin
 if auth.role()<>'service_role' then raise exception 'service_role required'; end if;
 select d.decrypted_secret into v_secret from vault.decrypted_secrets d join public.nava_secret_refs r on r.vault_secret_id=d.id where r.name=p_name limit 1;
 return v_secret;
end; $$;
create or replace function public.nava_delete_secret(p_name text)
returns boolean language plpgsql security definer set search_path='' as $$
declare v_id uuid;
begin
 if auth.role()<>'service_role' then raise exception 'service_role required'; end if;
 select vault_secret_id into v_id from public.nava_secret_refs where name=p_name;
 if v_id is null then return false; end if;
 delete from vault.secrets where id=v_id;
 delete from public.nava_secret_refs where name=p_name;
 return true;
end; $$;
create or replace function public.nava_consume_quota(p_user uuid,p_bucket text,p_limit integer,p_window_seconds integer)
returns boolean language plpgsql security definer set search_path='' as $$
declare v_start timestamptz; v_used integer;
begin
 if auth.role()<>'service_role' then raise exception 'service_role required'; end if;
 if p_window_seconds<=0 or p_limit<0 then raise exception 'invalid quota parameters'; end if;
 v_start:=to_timestamp(floor(extract(epoch from now())/p_window_seconds)*p_window_seconds);
 insert into public.nava_usage(user_id,bucket,window_start,used) values(p_user,p_bucket,v_start,1)
 on conflict(user_id,bucket,window_start) do update set used=public.nava_usage.used+1 returning used into v_used;
 return v_used<=p_limit;
end; $$;
revoke all on function public.nava_store_secret(text,text,text,uuid) from public,anon,authenticated;
revoke all on function public.nava_read_secret(text) from public,anon,authenticated;
revoke all on function public.nava_delete_secret(text) from public,anon,authenticated;
revoke all on function public.nava_consume_quota(uuid,text,integer,integer) from public,anon,authenticated;
grant execute on function public.nava_store_secret(text,text,text,uuid) to service_role;
grant execute on function public.nava_read_secret(text) to service_role;
grant execute on function public.nava_delete_secret(text) to service_role;
grant execute on function public.nava_consume_quota(uuid,text,integer,integer) to service_role;
insert into public.nava_app_config(id,config,revision) values(1,'{"files":{"enabled":true,"maxFiles":8,"maxFileSizeMB":20,"allowedMimeGroups":["image/*","application/pdf","text/*","application/json","application/vnd.openxmlformats-officedocument.*","application/vnd.ms-*"]},"image":{"model":"gpt-image-2.5-flare","enabled":true,"provider":"openai","defaultSize":"1024x1024"},"primary":{"model":"qwen/qwen4-35b-a3b-abliterated","provider":"kitani","reasoningEffort":"medium"},"privacy":{"retainDiagnosticsDays":30,"storeProviderPayloads":false,"storePromptsInDiagnostics":false},"routing":{"primaryFirst":true,"fallbackOnPrimaryFailure":false,"specialistSummaryReturnsToPrimary":true,"specialistOnlyForMissingCapabilities":true},"webSearch":{"model":"gpt-6.2-sol","enabled":true,"provider":"openai","forceSearch":false},"delegation":{"model":"gpt-6-luna","enabled":true,"provider":"openai","triggerFiles":true,"reasoningEffort":"medium","returnToPrimary":true,"triggerWebSearch":true}}'::jsonb,3);
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('nava-files','nava-files',false,20971520,array['application/pdf','image/jpeg','image/png','image/webp','image/gif','text/plain','text/markdown','text/csv','application/json','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.presentationml.presentation','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/msword','application/vnd.ms-excel','application/vnd.ms-powerpoint']);
create policy "Nava users read own files" on storage.objects for select to authenticated using(bucket_id='nava-files' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy "Nava users upload own files" on storage.objects for insert to authenticated with check(bucket_id='nava-files' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy "Nava users update own files" on storage.objects for update to authenticated using(bucket_id='nava-files' and (storage.foldername(name))[1]=(select auth.uid())::text) with check(bucket_id='nava-files' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy "Nava users delete own files" on storage.objects for delete to authenticated using(bucket_id='nava-files' and (storage.foldername(name))[1]=(select auth.uid())::text);
