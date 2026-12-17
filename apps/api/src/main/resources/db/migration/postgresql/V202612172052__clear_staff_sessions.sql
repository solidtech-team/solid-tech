-- Clear sessions saved before StaffPrincipal gained mustChangePassword so old cookies get 401 cleanly.
delete from spring_session;
