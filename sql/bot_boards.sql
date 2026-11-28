-- Panneaux Black Shrine (/blackshrine) et Blue Battlefield (/bluebattlefield).
-- À exécuter une fois dans le SQL Editor de Supabase (même projet que le site).
-- Une ligne par serveur Discord et par panneau ; `data` contient tout l'état
-- (groupes, inscrits, id des messages Discord...).

create table if not exists public.bot_boards (
    guild_id   text        not null,
    kind       text        not null check (kind in ('blackshrine', 'bluebattlefield')),
    data       jsonb       not null,
    updated_at timestamptz not null default now(),
    primary key (guild_id, kind)
);

-- Même politique que guild_configuration et messages_auto : RLS activé, aucune
-- policy. Seule la clé service_role du bot peut lire/écrire cette table.
alter table public.bot_boards enable row level security;
