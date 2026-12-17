insert into permissions values ('appointment.create'),('appointment.edit'),('appointment.override'),('schedule.manage'),('procedure.track');
insert into grants_map values ('Receptionist','appointment.create'),('Receptionist','appointment.edit'),('Receptionist','appointment.cancel'),('Super Administrator','appointment.override'),('Super Administrator','schedule.manage'),('Super Administrator','procedure.track');
alter table appointments add revision integer not null default 0, add override_reason text, add changed_by int references accounts;
alter table history add event text not null default 'status', add previous_start timestamptz, add scheduled_start timestamptz, add details jsonb;
alter table services add duration int not null default 30 check(duration between 5 and 480);
create table shifts(doctor int references doctors,weekday int check(weekday between 0 and 6),opens int not null check(opens>=0),closes int not null check(closes<=1440 and closes>opens), primary key(doctor,weekday));
create table days_off(doctor int references doctors,day date,primary key(doctor,day));
create table eligible(doctor int references doctors,service int references services,primary key(doctor,service));
create index patient_times on appointments(patient,starts);
create index appointment_history on history(appointment,id);
create function guard_times() returns trigger language plpgsql as $$
begin
 if new.status in ('cancelled','absent') then return new; end if;
 perform 1 from doctors where id=new.doctor for update;
 perform 1 from patients where id=new.patient for update;
 if exists(select 1 from appointments a where a.id<>new.id and a.status not in ('cancelled','absent')
 and a.starts<new.starts+new.minutes*interval '1 minute' and a.starts+a.minutes*interval '1 minute'>new.starts
 and (a.patient=new.patient or (a.doctor=new.doctor and not (coalesce(length(trim(new.override_reason)),0)>=8 and exists(select 1 from effective_permissions where id=new.changed_by and permission='appointment.override')))))
 then raise exception 'time conflict' using errcode='23P01';end if;
 return new;
end $$;
create trigger prevent_overlap before insert or update of starts,doctor,minutes,patient on appointments for each row execute function guard_times();
