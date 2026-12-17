insert into employees(name) values ('Demo Director'),('Demo Reviewer');
insert into accounts(subject,employee) select 'demo-director',id from employees where name='Demo Director';
insert into accounts(subject,employee) select 'demo-reviewer',id from employees where name='Demo Reviewer';
insert into memberships select id,'Medical Director' from accounts where subject='demo-director';
insert into memberships select id,'Consent Reviewer' from accounts where subject='demo-reviewer';
insert into templates default values;
insert into versions(template,version,author,content) values(1,1,1,'{"en":"Consultation · Training sample","ar":"استشارة تجريبية","textEn":"This sample demonstrates bilingual printing and handwritten signature spaces. It contains no approved medical or legal terms.","textAr":"هذا نموذج تجريبي لاختبار الطباعة باللغتين ومساحات التوقيع اليدوي. لا يتضمن أي نص طبي أو قانوني معتمد.","fields":[{"en":"Reference","ar":"المرجع","required":true}]}');
insert into required_forms values(1,1);
