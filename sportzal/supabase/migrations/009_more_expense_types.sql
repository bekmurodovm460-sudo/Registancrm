-- Chiqim turlari: tayyor ro'yxat kengaytirildi
insert into gym_tx_types(name, kind, subtype)
select v.name, 'out', 'other' from (values
  ('Elektr energiya'),('Suv'),('Gaz'),('Internet va aloqa'),('Tozalash / xo''jalik'),('Ta''mirlash'),
  ('Soliq'),('Sport anjomlari'),('Bar / ichimlik, ovqat'),('Murabbiy ulushi'),('Bonus'),('Avans'),
  ('Mijozga qaytarish'),('Transport'),('Dori-darmon / birinchi yordam'),('Dasturiy ta''minot'),('Bank xizmati'),('Xodimlar ovqati')
) v(name)
where not exists (select 1 from gym_tx_types t where t.name = v.name and t.kind = 'out');
