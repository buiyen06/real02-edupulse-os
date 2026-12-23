begin;
create table branches(id text primary key check(id in ('HN','HCM','DN')));
insert into branches values ('HN'),('HCM'),('DN');
create table sales(id text primary key,branch text references branches not null, unique(id,branch));
create table campaigns(id text primary key,branch text references branches not null, unique(id,branch));
insert into sales select b.id||n,b.id from branches b cross join generate_series(1,3) n;
insert into campaigns select n::text,(array['HN','HN','HCM','HCM','DN','DN'])[n] from generate_series(1,6)n;
create table profiles(id uuid primary key references auth.users, role text not null, branch text references branches,
 sale text unique, foreign key(sale,branch) references sales(id,branch),
 check(case role when 'sales' then branch is not null and sale is not null
 when 'branch_manager' then branch is not null and sale is null
 when 'ceo' then branch is null and sale is null when 'marketing' then branch is null and sale is null else false end));
create table leads(id bigint generated always as identity primary key,branch text not null references branches,
 sender text not null,at timestamptz not null,phone text check(phone ~ '^0[35789][0-9]{8}$'), captured_at timestamptz,
 assignee_id text,campaign_id text,source text not null check(source in ('Ads','Organic')),topic text,
 minutes numeric check(minutes>=0),trial boolean not null default false,
 status text default 'new' not null check(status in ('new','phone_captured','trial_booked','enrolled','lost')),
 note text not null default '',foreign key(assignee_id,branch) references sales(id,branch),
 foreign key(campaign_id,branch) references campaigns(id,branch));
create index by_phone on leads(phone,at);
create index by_sender on leads(sender,branch,at);
create table receipts(event_id text primary key,lead_id bigint references leads, extracted boolean default false,merged boolean default false);
create table ingestion_dead_letters(event_id text primary key references receipts, reason text not null);
create table spend(campaign_id text references campaigns,day date, amount bigint not null check(amount>=0),primary key(campaign_id,day));
create table enrollments(id text primary key, lead_id bigint unique not null references leads,at timestamptz not null);
create table payments(id text primary key,enrollment_id text references enrollments not null, amount bigint not null check(amount<>0),at timestamptz not null);
create table audit_log(id bigint generated always as identity primary key,actor uuid default auth.uid(),action text not null,at timestamptz default now());
create table posts(id bigint generated always as identity primary key, body text not null check(length(body) between 1 and 4000),
 topic text not null check(length(topic) between 1 and 80),audit jsonb,
 status text not null default 'Draft' check(status in ('Draft','Audited','Approved','Scheduled','Published')));
create table publishing_outbox(post bigint references posts,branch text references branches,due_at timestamptz not null,
 published_at timestamptz, mock_id text unique,h24 int,h72 int,primary key(post,branch));
create table settings(id boolean primary key check(id),enabled boolean not null);
insert into settings values(true,false);
create table telegram_outbox(id text primary key,payload text not null,state text default 'pending',
 attempts int default 0, available timestamptz default now(),message_id bigint);
create function immutable_record() returns trigger language plpgsql as $$
begin raise exception 'immutable'; end $$;
create trigger protect_transactions before update or delete or truncate on payments for each statement execute function immutable_record();
create trigger protect_history before update or delete or truncate on audit_log for each statement execute function immutable_record();
do $$ declare t text;
begin foreach t in array array['branches','sales','campaigns','profiles','leads','receipts','ingestion_dead_letters',
'spend','enrollments','payments','audit_log','posts','publishing_outbox','settings','telegram_outbox'] loop
 execute format('alter table %I enable row level security',t);
 execute format('revoke all on %I from public,anon,authenticated',t);
 execute format('grant all on %I to service_role',t);
end loop; end $$;
grant select on profiles,leads,enrollments,payments,posts,publishing_outbox to authenticated;
create policy own_profile on profiles for select using(id=auth.uid());
create policy visible_leads on leads for select using(exists(select from profiles p where
 p.role='ceo' or p.role='branch_manager' and p.branch=leads.branch or p.role='sales' and p.sale=leads.assignee_id));
create policy visible_orders on enrollments for select using(exists(select from leads l,profiles p where l.id=lead_id and p.role in ('ceo','branch_manager')));
create policy visible_cash on payments for select using(exists(select from enrollments e where e.id=enrollment_id));
create policy visible_posts on posts for select using(exists(select from profiles where role in ('ceo','marketing')));
create policy visible_schedule on publishing_outbox for select using(exists(select from posts where id=post));
commit;
