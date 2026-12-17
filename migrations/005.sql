insert into permissions values ('catalog.manage'),('price.manage');
insert into grants_map values ('Super Administrator','catalog.manage'),('Super Administrator','price.manage');
create table catalog_state(singleton boolean primary key default true check(singleton),revision integer not null default 0);
insert into catalog_state default values;
create table specialties(id int generated always as identity primary key,name text not null,arabic text not null,active boolean not null default true);
create table categories(id int generated always as identity primary key,name text not null,arabic text not null,active boolean not null default true);
create unique index unique_specialty on specialties(lower(name));
create unique index unique_category on categories(lower(name));
alter table doctors add arabic text, add specialty int references specialties, add portrait bytea;
alter table services add arabic text, add specialty int references specialties, add category int references categories, add description text;
create table price_history(id bigint generated always as identity primary key, service int not null references services, fils bigint not null check(fils>=0),actor int references accounts,at timestamptz not null default now());
insert into price_history(service,fils) select id,price_fils from services;
alter table appointments add booked_fils bigint check(booked_fils>=0);
update appointments a set booked_fils=coalesce((select price_fils from visits where appointment=a.id),s.price_fils) from services s where s.id=a.service;
create function capture_booking_price() returns trigger language plpgsql as $$
begin
 if tg_op='INSERT' or new.service is distinct from old.service then
 select price_fils into new.booked_fils from services where id=new.service;
 end if;
 return new;
end $$;
create trigger keep_booking_price before insert or update of service on appointments for each row execute function capture_booking_price();
