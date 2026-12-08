-- ============================================================
-- FILE « À VALIDER » DU HUB : 08/12/2026
--
-- POURQUOI : les agents Claude (commercial, comptable, community, admin...)
-- préparent des mails, devis, posts et messages WhatsApp. Au lieu de les
-- éparpiller entre Gmail, WhatsApp et la conversation, ils les déposent ici.
-- Romain voit tout dans l'onglet « À valider » du Hub (ordinateur ou
-- téléphone) et répond en un clic : Valider, À modifier (avec une note),
-- Refuser. Rien n'est envoyé tout seul : un mail reste un brouillon Gmail.
--
-- COMMENT L'APPLIQUER : Supabase → SQL Editor → coller tout ce fichier → Run.
-- On peut relancer ce fichier sans risque : il ne supprime rien.
--
-- SÉCURITÉ :
--  * L'équipe connectée au Hub lit et met à jour la file (RLS authenticated).
--  * Les agents Claude n'ont pas de compte : ils passent par trois fonctions
--    (a_valider_ajouter / a_valider_lister / a_valider_marquer) qui exigent
--    un jeton secret. Le jeton est rangé dans la table a_valider_jeton, que
--    personne ne peut lire par l'API, et sur le Mac dans
--    ~/.pullup-secrets/a-valider-jeton (jamais dans un fichier publié).
--  * Aucune suppression possible par l'API.
-- ============================================================

create table if not exists a_valider (
  id uuid default gen_random_uuid() primary key,
  created_at timestamptz not null default now(),
  type text not null default 'autre'
    check (type in ('mail','devis','facture','presentation','post','whatsapp','document','autre')),
  titre text not null,
  destinataire text,              -- client, contact ou réseau visé
  client text,
  contenu text,                   -- le texte à relire
  lien text,                      -- brouillon Gmail, fichier en ligne...
  fichier text,                   -- chemin du fichier sur le Mac (devis PDF, présentation)
  agent text,                     -- commercial, comptable, community, admin, claude
  montant_ht numeric,
  echeance date,                  -- à valider avant le...
  source_id text unique,          -- identifiant d'origine (ex. id du brouillon Gmail) : évite les doublons
  statut text not null default 'a_valider'
    check (statut in ('a_valider','valide','a_modifier','refuse','fait')),
  commentaire text,               -- la note de Romain (« baisse de 10 % », « change la date »...)
  decide_le timestamptz,
  decide_par text
);

create index if not exists a_valider_statut_idx on a_valider (statut, created_at desc);

alter table a_valider enable row level security;

drop policy if exists "a_valider lecture equipe" on a_valider;
create policy "a_valider lecture equipe" on a_valider
  for select to authenticated using (true);

drop policy if exists "a_valider ajout equipe" on a_valider;
create policy "a_valider ajout equipe" on a_valider
  for insert to authenticated with check (true);

drop policy if exists "a_valider decision equipe" on a_valider;
create policy "a_valider decision equipe" on a_valider
  for update to authenticated using (true) with check (true);

-- Temps réel : le Hub voit arriver un nouvel élément sans recharger
do $$ begin
  alter publication supabase_realtime add table a_valider;
exception when duplicate_object then null; when undefined_object then null;
end $$;

-- ---------- Jeton des agents ----------
create table if not exists a_valider_jeton (
  jeton text primary key,
  cree_le timestamptz default now()
);
alter table a_valider_jeton enable row level security;
-- (aucune policy : illisible par l'API, seules les fonctions ci-dessous le consultent)

create or replace function a_valider_jeton_ok(p_jeton text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from a_valider_jeton where jeton = p_jeton and length(p_jeton) >= 32);
$$;

-- Un agent dépose (ou met à jour, tant que Romain n'a pas décidé) un élément
create or replace function a_valider_ajouter(p_jeton text, p_item jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not a_valider_jeton_ok(p_jeton) then raise exception 'jeton invalide'; end if;
  insert into a_valider (type, titre, destinataire, client, contenu, lien, fichier, agent,
                         montant_ht, echeance, source_id)
  values (coalesce(p_item->>'type','autre'), p_item->>'titre', p_item->>'destinataire',
          p_item->>'client', p_item->>'contenu', p_item->>'lien', p_item->>'fichier',
          p_item->>'agent', nullif(p_item->>'montant_ht','')::numeric,
          nullif(p_item->>'echeance','')::date, p_item->>'source_id')
  on conflict (source_id) do update set
    titre = excluded.titre, destinataire = excluded.destinataire, client = excluded.client,
    contenu = excluded.contenu, lien = excluded.lien, fichier = excluded.fichier,
    montant_ht = excluded.montant_ht, echeance = excluded.echeance,
    statut = 'a_valider', commentaire = null, decide_le = null, decide_par = null
    where a_valider.statut in ('a_valider','a_modifier')
  returning id into v_id;
  return v_id;
end $$;

-- Un agent relit les décisions de Romain (par défaut : celles des 30 derniers jours)
create or replace function a_valider_lister(p_jeton text, p_statut text default null)
returns setof a_valider
language plpgsql stable security definer set search_path = public as $$
begin
  if not a_valider_jeton_ok(p_jeton) then raise exception 'jeton invalide'; end if;
  return query select * from a_valider
    where (p_statut is null or statut = p_statut)
      and created_at > now() - interval '60 days'
    order by created_at desc;
end $$;

-- Un agent marque un élément « fait » (envoyé, publié) ou le retire (refusé)
create or replace function a_valider_marquer(p_jeton text, p_id uuid, p_statut text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not a_valider_jeton_ok(p_jeton) then raise exception 'jeton invalide'; end if;
  if p_statut not in ('fait','refuse','a_valider') then raise exception 'statut non autorisé'; end if;
  update a_valider set statut = p_statut,
    decide_le = coalesce(decide_le, now()), decide_par = coalesce(decide_par, 'agent')
  where id = p_id;
end $$;

revoke all on function a_valider_jeton_ok(text) from public, anon, authenticated;
revoke all on function a_valider_ajouter(text, jsonb) from public;
revoke all on function a_valider_lister(text, text) from public;
revoke all on function a_valider_marquer(text, uuid, text) from public;
grant execute on function a_valider_ajouter(text, jsonb) to anon, authenticated;
grant execute on function a_valider_lister(text, text) to anon, authenticated;
grant execute on function a_valider_marquer(text, uuid, text) to anon, authenticated;
