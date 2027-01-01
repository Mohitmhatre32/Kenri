-- Cleanup + publish ONLY the 5 real, domain-accurate rulepacks.
-- Removes copy-pasted placeholder draft stubs (uk.universal-credit, us.federal.snap,
-- us.federal.pell-grant, eu.erasmus-plus, in.central.csss, in.central.post-matric,
-- in.example.merit-scholarship) from interactive checkers so citizens never see
-- nonsense questions like "Enrolled?" on Universal Credit or SNAP.
--
-- Safe to re-run anytime in Supabase SQL Editor.

begin;

do $$
declare
  actor_id uuid;
begin
  select id into actor_id
  from public.workspace_members
  where role = 'master_admin'
  order by joined_at asc
  limit 1;

  if actor_id is null then
    select id into actor_id
    from public.workspace_members
    where role = 'admin'
    order by joined_at asc
    limit 1;
  end if;

  if actor_id is null then
    raise exception 'No master_admin or admin found in public.workspace_members. Sign into /workspace first.';
  end if;

  with updated as (
    update public.workspace_live_programs
    set questions_spec = '{}'::jsonb,
        rulepack_spec = '{}'::jsonb,
        live_version = live_version + 1
    where rulepack_spec->>'id' in (
      'uk.universal-credit',
      'us.federal.snap',
      'us.federal.pell-grant',
      'eu.erasmus-plus',
      'in.central.csss',
      'in.central.post-matric',
      'in.example.merit-scholarship'
    )
      and (
        questions_spec is distinct from '{}'::jsonb
        or rulepack_spec is distinct from '{}'::jsonb
      )
    returning id
  )
  insert into public.workspace_events (proposal_id, actor_id, action, note)
  select id, actor_id, 'rulepack_cleanup', 'Removed placeholder eligibility questions and rulepack from the live program.'
  from updated;
end $$;

commit;

-- Verify only genuine, domain-accurate interactive checkers remain:
select slug, title, region, rulepack_spec->>'id' as rulepack_id
from public.workspace_live_programs
where rulepack_spec <> '{}'::jsonb and questions_spec <> '{}'::jsonb
order by region, title;
