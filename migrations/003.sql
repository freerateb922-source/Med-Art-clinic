alter table patients add column registered_by integer references accounts,
 add column first_name text, add column last_name text, add column arabic text,
 add column dob date, add column name_key text, add column contact jsonb not null default '{}';
update patients set name_key=lower(regexp_replace(name,'[[:space:]]+','','g'));
create index patient_identity on patients(name_key,dob);
create table patient_documents_index(patient integer primary key references patients, digest text unique not null);
create table intake(patient integer primary key references patients, reported jsonb not null, recorded_by integer not null references accounts, recorded_at timestamptz default now() not null);
create table registration_rules(singleton boolean primary key default true check(singleton),revision integer not null default 0,required jsonb not null default '[]');
insert into registration_rules(singleton) values(true);
insert into permissions values ('intake.create'),('identity.search');
insert into grants_map values ('Receptionist','patient.create'),('Receptionist','intake.create'),('Super Administrator','identity.search');
