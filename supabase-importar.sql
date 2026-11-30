-- Mi Fútbol JV32 · v11.79 · Importar jugadores desde Excel o CSV
-- Añade la fecha de nacimiento de cada jugador (se importa desde Excel y se puede poner a mano).
-- Se puede ejecutar varias veces sin problema (SQL Editor de Supabase › pegar › Run).
-- Sin esto la app sigue funcionando: importa el resto de datos y avisa de que la fecha no se guarda.

alter table public.futbol_personal_jugadores add column if not exists fecha_nacimiento date;

alter table public.futbol_personal_jugadores drop constraint if exists jugadores_fecha_nacimiento_ok;
alter table public.futbol_personal_jugadores
  add constraint jugadores_fecha_nacimiento_ok check (
    fecha_nacimiento is null or fecha_nacimiento between date '1940-01-01' and date '2100-01-01'
  ) not valid;

-- Comprobación: debe salir «fecha_nacimiento | date»
select column_name, data_type from information_schema.columns
where table_schema = 'public' and table_name = 'futbol_personal_jugadores'
  and column_name = 'fecha_nacimiento';
