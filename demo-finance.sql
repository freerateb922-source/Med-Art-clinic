insert into memberships values (1,'Accountant');
insert into roles values ('Demo finance lead');
insert into memberships values (1,'Demo finance lead');
insert into grants_map values ('Demo finance lead','finance.refund'),('Demo finance lead','finance.methods');
insert into employees(name) values ('Demo Accountant');
insert into accounts(subject,employee) select 'demo-accountant',id from employees where name='Demo Accountant';
insert into memberships select id,'Accountant' from accounts where subject='demo-accountant';
