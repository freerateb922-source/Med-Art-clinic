insert into shifts select id,w,540,1080 from doctors cross join generate_series(0,6) w;
insert into eligible select d.id,s.id from doctors d cross join services s;
