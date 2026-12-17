insert into employees(name) values ('Rateb'),('Lina');
insert into accounts(employee,subject) values (1,'demo-manager'),(2,'demo-reception');
insert into memberships values (1,'Super Administrator'),(1,'Receptionist'),(2,'Receptionist');
insert into doctors(name) values ('Maya Kareem'),('Omar Salem'),('Sara Ali');
insert into services(name,price_fils) values ('Consultation',25000),('Skin care',45000),('Review',10000);
insert into patients(name,mobile) select n,'+97100000'||lpad(i::text,4,'0') from unnest(array['Lara Hassan','Adam Saleh','Mira Faris','Nora Adel','Rami Khaled','Dana Omar','Salma Karim','Karim Said','Yara Amin','Hala Fares','Tala Ahmad','Zain Ali','Reem Kamal','Ali Hamad','Amal Sami','Lina Salah']) with ordinality t(n,i);
insert into appointments(patient,doctor,service,starts,minutes,followup,status)
select i,1+(i-1)%3,1+(i-1)%3,date_trunc('day',now(),'Asia/Dubai')+interval '9 hour'+(i-1)*interval '30 minute',30,i in (3,6,9,12),s from unnest(array['completed','completed','absent','progress','arrived','arrived','confirmed','booked','confirmed','cancelled','confirmed','booked','booked','confirmed']) with ordinality t(s,i);
insert into history(appointment,status) select id,status from appointments;
insert into visits(appointment,doctor_name,service_name,price_fils) select a.id,d.name,s.name,s.price_fils from appointments a join doctors d on d.id=a.doctor join services s on s.id=a.service where status in ('arrived','completed','progress');
insert into procedures(visit,started,finished) select v.id,a.starts,case when status='completed' then a.starts+interval '30 minute' end from visits v join appointments a on a.id=v.appointment where status in ('progress','completed');
