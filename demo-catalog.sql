insert into specialties(name,arabic) values ('Dermatology','الأمراض الجلدية'),('Plastic surgery','جراحة التجميل'),('Aesthetic medicine','الطب التجميلي');
insert into categories(name,arabic) values ('Consultations','الاستشارات'),('Treatments','العلاجات');
update doctors set specialty=id;
update services set category=case when id=2 then 2 else 1 end, specialty=case when id=2 then 1 end, arabic=case id when 1 then 'استشارة' when 2 then 'العناية بالبشرة' else 'متابعة' end;
