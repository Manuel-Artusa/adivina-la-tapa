-- Top de Juegos Rock. Pegar entero en Supabase → SQL Editor → Run.
-- Se puede correr las veces que haga falta: crea o actualiza la tabla sin borrar puntajes.

create table if not exists puntajes (
  id bigint generated always as identity primary key,
  nombre text not null check (char_length(nombre) between 1 and 20),
  puntos int not null,
  modo text not null,
  genero text not null default 'todos',
  dia date not null default (now() at time zone 'America/Argentina/Buenos_Aires')::date,
  created_at timestamptz not null default now()
);

-- Id anónimo de cada dispositivo (lo genera el juego)
alter table puntajes add column if not exists jugador uuid;

-- Reglas generales de qué se puede guardar
alter table puntajes drop constraint if exists puntajes_puntos_check;
alter table puntajes drop constraint if exists puntajes_modo_check;
alter table puntajes drop constraint if exists puntajes_genero_check;
alter table puntajes add constraint puntajes_puntos_check check (puntos between 0 and 500);
-- Cualquier juego (nombre corto en minúsculas): así los juegos nuevos no necesitan tocar esto
alter table puntajes add constraint puntajes_modo_check check (modo ~ '^[a-z]{3,20}$');
alter table puntajes add constraint puntajes_genero_check check (genero in ('todos','nac','int','facil','normal','dificil','diario'));

-- Un solo puntaje por dispositivo, por juego y por día (el segundo intento se rechaza)
create unique index if not exists puntajes_uno_por_dia on puntajes (jugador, modo, genero, dia) where jugador is not null;

-- Índices para que los tops carguen rápido
create index if not exists puntajes_top_idx on puntajes (modo, genero, dia, puntos desc);
create index if not exists puntajes_dia_idx on puntajes (dia);

-- Permisos: cualquiera puede ver el top. Para subir un puntaje tiene que ser
-- del desafío de HOY, con id de dispositivo y con un puntaje posible para ese juego.
-- Nadie puede editar ni borrar.
alter table puntajes enable row level security;
drop policy if exists "ver top" on puntajes;
drop policy if exists "subir puntaje" on puntajes;
create policy "ver top" on puntajes for select using (true);
create policy "subir puntaje" on puntajes for insert with check (
  jugador is not null
  -- el día de hoy, o el anterior hasta las 00:30 (un juego empezado antes de la medianoche suma a su día)
  and (dia = (now() at time zone 'America/Argentina/Buenos_Aires')::date
       or (dia = (now() at time zone 'America/Argentina/Buenos_Aires')::date - 1
           and (now() at time zone 'America/Argentina/Buenos_Aires')::time < '00:30'))
  and (
       -- formato viejo (se dejan para no romper puntajes de días anteriores)
       (modo = 'diario' and genero = 'todos' and puntos <= 50)
    or (modo = 'tema'   and genero = 'todos' and puntos <= 6)
    -- Tapa del día sobre 100 (va de a 2)
    or (modo = 'diario' and genero = 'diario' and puntos <= 100 and puntos % 2 = 0)
    -- el resto de los desafíos del día (incluido el Tema del día) sobre 100, de a 10; la grilla hasta 120
    or (modo not in ('diario','normal') and genero = 'diario'
        and puntos <= (case when modo = 'grilla' then 120 else 100 end)
        and puntos % (case when modo in ('pato','piojos') then 5 else 10 end) = 0)  -- ¿De qué disco es? y Completá la letra van de a 5
  )
);

-- ===== Publicaciones automáticas en Instagram (tarea de GitHub "Publicar en Instagram") =====
-- Tabla interna: guarda el token de Instagram (se renueva solo) y qué se publicó cada día.
-- Sin políticas: solo la puede leer o escribir la clave secreta (service_role) que usa la tarea, nunca la página.
create table if not exists redes (
  clave text primary key,
  valor text,
  actualizado timestamptz not null default now()
);
alter table redes enable row level security;

-- Carpeta pública donde la tarea deja las imágenes y videos del día (Instagram las baja de ahí).
-- Se borran solas a los 4 días.
insert into storage.buckets (id, name, public)
values ('redes', 'redes', true)
on conflict (id) do update set public = true;


-- ===== Cuentas con Google: el progreso de cada jugador (nombre, rachas, récords, desafíos jugados) =====
-- Cada uno puede leer y guardar solo su propia fila. Antes de usarlo: activar Google en Authentication → Providers.
create table if not exists cuentas (
  user_id uuid primary key references auth.users(id) on delete cascade,
  datos jsonb not null default '{}'::jsonb check (octet_length(datos::text) < 300000),
  actualizado timestamptz not null default now()
);
alter table cuentas enable row level security;
drop policy if exists "ver mi cuenta" on cuentas;
drop policy if exists "crear mi cuenta" on cuentas;
drop policy if exists "guardar mi cuenta" on cuentas;
create policy "ver mi cuenta" on cuentas for select using (auth.uid() = user_id);
create policy "crear mi cuenta" on cuentas for insert with check (auth.uid() = user_id);
create policy "guardar mi cuenta" on cuentas for update using (auth.uid() = user_id) with check (auth.uid() = user_id);


-- ===== Chat general =====
-- Leen todos; escriben solo los que entraron con Google. Prohibido spoilear: el moderador borra y banea.
-- Los controles están acá (no en la página): sin sesión no se escribe, el baneado no escribe, 1 mensaje cada 5 s, sin links.
-- Los mensajes de más de 7 días se borran solos. El user_id no se muestra a nadie (solo se leen las columnas públicas).
create table if not exists chat (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  nombre text not null check (char_length(nombre) between 1 and 20),
  texto text not null check (char_length(texto) between 1 and 300),
  mod boolean not null default false,
  reportes int not null default 0,
  creado timestamptz not null default now()
);
create index if not exists chat_creado on chat (creado);
create index if not exists chat_usuario on chat (user_id, creado);
create table if not exists chat_moderadores (user_id uuid primary key references auth.users(id) on delete cascade);
create table if not exists chat_baneados (user_id uuid primary key references auth.users(id) on delete cascade, nombre text, motivo text, creado timestamptz not null default now());
create table if not exists chat_reportes (msg bigint references chat(id) on delete cascade, user_id uuid references auth.users(id) on delete cascade, primary key (msg, user_id));
alter table chat enable row level security;
alter table chat_moderadores enable row level security; -- sin políticas: nadie las lee ni las toca desde la página
alter table chat_baneados enable row level security;
alter table chat_reportes enable row level security;

create or replace function chat_es_mod() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from chat_moderadores where user_id = auth.uid()) $$;

create or replace function chat_antes() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Entrá con Google para escribir'; end if;
  if exists (select 1 from chat_baneados where user_id = auth.uid()) then raise exception 'baneado'; end if;
  if exists (select 1 from chat where user_id = auth.uid() and creado > now() - interval '5 seconds') then raise exception 'despacio'; end if;
  new.user_id := auth.uid(); new.creado := now(); new.reportes := 0; new.mod := chat_es_mod();
  new.texto := btrim(new.texto); new.nombre := btrim(new.nombre);
  if char_length(new.texto) = 0 then raise exception 'vacio'; end if;
  if not new.mod and new.texto ~* '(https?://|www\.|\.(com|ar|net|org|io|ly)\y)' then raise exception 'links'; end if;
  if not new.mod and new.nombre ~* '(juegos ?rock|moderador|admin)' then raise exception 'nombre'; end if;
  delete from chat where creado < now() - interval '7 days';
  return new;
end $$;
drop trigger if exists chat_antes on chat;
create trigger chat_antes before insert on chat for each row execute function chat_antes();

drop policy if exists "leer chat" on chat;
drop policy if exists "escribir chat" on chat;
drop policy if exists "borrar chat" on chat;
create policy "leer chat" on chat for select using (true);
create policy "escribir chat" on chat for insert to authenticated with check (true); -- lo controla chat_antes()
create policy "borrar chat" on chat for delete to authenticated using (chat_es_mod() or user_id = auth.uid());
revoke all on chat from anon, authenticated;
grant select (id, nombre, texto, mod, reportes, creado) on chat to anon, authenticated;
grant insert (nombre, texto) on chat to authenticated;
grant delete on chat to authenticated;

-- lo que la página necesita saber de quien está mirando
create or replace function chat_yo() returns json language sql stable security definer set search_path = public as $$
  select json_build_object('mod', chat_es_mod(), 'baneado', exists (select 1 from chat_baneados where user_id = auth.uid()), 'mios',
    coalesce((select json_agg(id) from chat where user_id = auth.uid()), '[]'::json)) $$;
-- banear desde un mensaje: se borran todos sus mensajes y no puede escribir más
create or replace function chat_banear(msg bigint, motivo text default 'spoiler') returns void language plpgsql security definer set search_path = public as $$
declare u uuid; n text;
begin
  if not chat_es_mod() then raise exception 'solo moderadores'; end if;
  select c.user_id, c.nombre into u, n from chat c where c.id = msg;
  if u is null then return; end if;
  if exists (select 1 from chat_moderadores where user_id = u) then raise exception 'no se puede banear a un moderador'; end if;
  insert into chat_baneados (user_id, nombre, motivo) values (u, n, left(motivo, 100)) on conflict (user_id) do nothing;
  delete from chat where user_id = u;
end $$;
create or replace function chat_baneados_lista() returns table (user_id uuid, nombre text, motivo text, creado timestamptz)
  language sql stable security definer set search_path = public as $$
  select b.user_id, b.nombre, b.motivo, b.creado from chat_baneados b where chat_es_mod() order by b.creado desc limit 200 $$;
create or replace function chat_desbanear(u uuid) returns void language plpgsql security definer set search_path = public as $$
begin if not chat_es_mod() then raise exception 'solo moderadores'; end if; delete from chat_baneados where user_id = u; end $$;
create or replace function chat_reportar(msg bigint) returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return; end if;
  insert into chat_reportes (msg, user_id) values (msg, auth.uid()) on conflict do nothing;
  if found then update chat set reportes = reportes + 1 where id = msg; end if;
end $$;
revoke execute on function chat_banear(bigint, text), chat_baneados_lista(), chat_desbanear(uuid), chat_reportar(bigint), chat_yo() from public, anon;
grant execute on function chat_banear(bigint, text), chat_baneados_lista(), chat_desbanear(uuid), chat_reportar(bigint), chat_yo() to authenticated;

-- Moderador: correr UNA vez a mano en el editor SQL de Supabase, con tu mail de Google (no lo dejes escrito acá):
--   insert into chat_moderadores select id from auth.users where email = 'TU_MAIL' on conflict do nothing;


-- ===== Avisos diarios: se sacaron (2/12). Para borrar lo que quedó en la base:
--   drop function if exists push_alta(text, text, text), push_baja(text), aviso_clave_publica();
--   drop table if exists push_suscripciones, avisos_config;


-- ===== Buzón: sugerencias y errores que manda la gente desde la página =====
-- Cualquiera puede escribir (con o sin cuenta); solo los moderadores del chat (chat_moderadores) los leen, desde "Yo".
create table if not exists buzon (
  id bigint generated always as identity primary key,
  tipo text not null check (tipo in ('sugerencia', 'error', 'otro')),
  texto text not null check (char_length(texto) between 3 and 1500),
  contacto text check (char_length(contacto) <= 120),
  pagina text check (char_length(pagina) <= 200),
  nav text check (char_length(nav) <= 300),
  jugador text check (char_length(jugador) <= 60),
  nombre text check (char_length(nombre) <= 40),
  leido boolean not null default false,
  creado timestamptz not null default now()
);
alter table buzon enable row level security;
revoke all on buzon from anon, authenticated;
grant insert (tipo, texto, contacto, pagina, nav, jugador, nombre) on buzon to anon, authenticated;
drop policy if exists "escribir buzon" on buzon;
create policy "escribir buzon" on buzon for insert to anon, authenticated with check (true);
create or replace function buzon_antes() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from buzon where creado > now() - interval '1 hour') >= 60 then raise exception 'lleno'; end if;
  if new.jugador is not null and (select count(*) from buzon where jugador = new.jugador and creado > now() - interval '10 minutes') >= 3 then raise exception 'despacio'; end if;
  new.creado := now(); new.leido := false; new.texto := btrim(new.texto);
  return new;
end $$;
drop trigger if exists buzon_antes on buzon;
create trigger buzon_antes before insert on buzon for each row execute function buzon_antes();
create or replace function buzon_lista() returns setof buzon language sql stable security definer set search_path = public as $$
  select * from buzon where chat_es_mod() order by creado desc limit 300 $$;
create or replace function buzon_marcar(msg bigint, leido boolean default true) returns void language plpgsql security definer set search_path = public as $$
begin if not chat_es_mod() then raise exception 'solo moderadores'; end if; update buzon set leido = buzon_marcar.leido where id = msg; end $$;
create or replace function buzon_borrar(msg bigint) returns void language plpgsql security definer set search_path = public as $$
begin if not chat_es_mod() then raise exception 'solo moderadores'; end if; delete from buzon where id = msg; end $$;
revoke execute on function buzon_lista(), buzon_marcar(bigint, boolean), buzon_borrar(bigint) from public, anon;
grant execute on function buzon_lista(), buzon_marcar(bigint, boolean), buzon_borrar(bigint) to authenticated;

-- ===== Ligas de amigos =====
-- Cada liga tiene un código para invitar. El ranking de la liga se arma con los puntajes públicos de sus miembros.
-- Cada jugador tiene una "clave de ligas" (al azar, guardada en su navegador y en su cuenta de Google) que es la que
-- permite salir, echar o ver sus ligas: el id de jugador es público (está en puntajes) y no alcanza para eso.
-- Las tablas no se leen directo: todo pasa por las funciones de abajo.
create table if not exists ligas (
  id bigint generated always as identity primary key,
  codigo text not null unique,
  nombre text not null check (char_length(nombre) between 2 and 30),
  creador_clave text not null,
  creada date not null default (now() at time zone 'America/Argentina/Buenos_Aires')::date,
  creado timestamptz not null default now()
);
create table if not exists liga_miembros (
  liga_id bigint not null references ligas(id) on delete cascade,
  jugador text not null check (char_length(jugador) between 8 and 60),
  clave text not null check (char_length(clave) between 20 and 80),
  nombre text not null check (char_length(nombre) between 1 and 20),
  unida timestamptz not null default now(),
  primary key (liga_id, jugador)
);
create index if not exists liga_miembros_clave on liga_miembros (clave);
alter table ligas enable row level security;
alter table liga_miembros enable row level security;
revoke all on ligas, liga_miembros from anon, authenticated;

create or replace function liga_ok(p_jugador text, p_clave text, p_nombre text) returns void language plpgsql immutable as $$
begin
  if p_jugador is null or char_length(p_jugador) not between 8 and 60 then raise exception 'jugador'; end if;
  if p_clave is null or char_length(p_clave) not between 20 and 80 then raise exception 'clave'; end if;
  if p_nombre is null or char_length(btrim(p_nombre)) not between 1 and 20 then raise exception 'nombre'; end if;
end $$;

-- crear: devuelve el código (6 letras/números sin los que se confunden)
create or replace function liga_crear(p_nombre_liga text, p_jugador text, p_clave text, p_nombre text) returns text
  language plpgsql security definer set search_path = public as $$
declare c text; lid bigint; letras text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  perform liga_ok(p_jugador, p_clave, p_nombre);
  if char_length(btrim(coalesce(p_nombre_liga,''))) not between 2 and 30 then raise exception 'nombre de liga'; end if;
  if (select count(*) from ligas where creador_clave = p_clave) >= 5 then raise exception 'muchas creadas'; end if;
  if (select count(*) from liga_miembros where clave = p_clave) >= 10 then raise exception 'muchas ligas'; end if;
  if (select count(*) from ligas where creado > now() - interval '1 hour') >= 200 then raise exception 'lleno'; end if;
  loop
    c := ''; for i in 1..6 loop c := c || substr(letras, 1 + floor(random() * length(letras))::int, 1); end loop;
    exit when not exists (select 1 from ligas where codigo = c);
  end loop;
  insert into ligas (codigo, nombre, creador_clave) values (c, btrim(p_nombre_liga), p_clave) returning id into lid;
  insert into liga_miembros (liga_id, jugador, clave, nombre) values (lid, p_jugador, p_clave, btrim(p_nombre));
  return c;
end $$;

-- para la invitación: nombre de la liga y cuántos son (sin datos de nadie)
create or replace function liga_ver(p_codigo text) returns table (nombre text, miembros int, creada date)
  language sql stable security definer set search_path = public as $$
  select l.nombre, (select count(*)::int from liga_miembros m where m.liga_id = l.id), l.creada from ligas l where l.codigo = upper(btrim(p_codigo)) $$;

-- unirse: 'ok', 'ya' (ya estabas), 'no' (no existe), 'llena', 'muchas' (ya estás en 10), 'ocupado' (ese jugador ya está con otra clave)
create or replace function liga_unirse(p_codigo text, p_jugador text, p_clave text, p_nombre text) returns text
  language plpgsql security definer set search_path = public as $$
declare lid bigint; otra text;
begin
  perform liga_ok(p_jugador, p_clave, p_nombre);
  select id into lid from ligas where codigo = upper(btrim(p_codigo));
  if lid is null then return 'no'; end if;
  select clave into otra from liga_miembros where liga_id = lid and jugador = p_jugador;
  if otra is not null then
    if otra <> p_clave then return 'ocupado'; end if;
    update liga_miembros set nombre = btrim(p_nombre) where liga_id = lid and jugador = p_jugador; return 'ya';
  end if;
  if exists (select 1 from liga_miembros where liga_id = lid and clave = p_clave) then return 'ya'; end if;
  if (select count(*) from liga_miembros where liga_id = lid) >= 100 then return 'llena'; end if;
  if (select count(*) from liga_miembros where clave = p_clave) >= 10 then return 'muchas'; end if;
  insert into liga_miembros (liga_id, jugador, clave, nombre) values (lid, p_jugador, p_clave, btrim(p_nombre));
  return 'ok';
end $$;

-- mis ligas (y de paso actualiza el nombre con el que aparezco)
create or replace function liga_mias(p_clave text, p_nombre text default null)
  returns table (codigo text, nombre text, creada date, miembros int, soy_creador boolean)
  language plpgsql security definer set search_path = public as $$
begin
  if p_clave is null or char_length(p_clave) not between 20 and 80 then return; end if;
  if p_nombre is not null and char_length(btrim(p_nombre)) between 1 and 20 then
    update liga_miembros set nombre = btrim(p_nombre) where clave = p_clave and liga_miembros.nombre <> btrim(p_nombre); end if;
  return query select l.codigo, l.nombre, l.creada, (select count(*)::int from liga_miembros x where x.liga_id = l.id), l.creador_clave = p_clave
    from ligas l where exists (select 1 from liga_miembros m where m.liga_id = l.id and m.clave = p_clave) order by l.creado;
end $$;

-- los de la liga (para armar su ranking con los puntajes públicos)
create or replace function liga_jugadores(p_codigo text) returns table (jugador text, nombre text, unida timestamptz)
  language sql stable security definer set search_path = public as $$
  select m.jugador, m.nombre, m.unida from liga_miembros m join ligas l on l.id = m.liga_id where l.codigo = upper(btrim(p_codigo)) order by m.unida $$;

-- salir; si no queda nadie, la liga se borra; si sale el que la creó, queda a cargo el que entró primero
create or replace function liga_salir(p_codigo text, p_clave text) returns void language plpgsql security definer set search_path = public as $$
declare lid bigint; cre text; sig text;
begin
  select id, creador_clave into lid, cre from ligas where codigo = upper(btrim(p_codigo));
  if lid is null then return; end if;
  delete from liga_miembros where liga_id = lid and clave = p_clave;
  select clave into sig from liga_miembros where liga_id = lid order by unida limit 1;
  if sig is null then delete from ligas where id = lid;
  elsif cre = p_clave then update ligas set creador_clave = sig where id = lid; end if;
end $$;

-- echar a alguien (solo el que la creó)
create or replace function liga_echar(p_codigo text, p_clave text, p_jugador text) returns void language plpgsql security definer set search_path = public as $$
declare lid bigint;
begin
  select id into lid from ligas where codigo = upper(btrim(p_codigo)) and creador_clave = p_clave;
  if lid is null then raise exception 'solo quien creó la liga'; end if;
  delete from liga_miembros where liga_id = lid and jugador = p_jugador and clave <> p_clave;
end $$;

-- pasar las ligas de una clave a otra (cuando el jugador entra con Google en otro dispositivo y se queda con la clave de la cuenta)
create or replace function liga_mover_clave(p_vieja text, p_nueva text) returns void language plpgsql security definer set search_path = public as $$
begin
  if p_vieja is null or p_nueva is null or p_vieja = p_nueva or length(p_vieja) < 20 or length(p_nueva) < 20 then return; end if;
  delete from liga_miembros m where m.clave = p_vieja and exists (select 1 from liga_miembros o where o.liga_id = m.liga_id and o.clave = p_nueva);
  update liga_miembros set clave = p_nueva where clave = p_vieja;
  update ligas set creador_clave = p_nueva where creador_clave = p_vieja;
end $$;

revoke execute on function liga_ok(text, text, text) from public, anon, authenticated;
grant execute on function liga_crear(text, text, text, text), liga_ver(text), liga_unirse(text, text, text, text), liga_mias(text, text),
  liga_jugadores(text), liga_salir(text, text), liga_echar(text, text, text), liga_mover_clave(text, text) to anon, authenticated;
