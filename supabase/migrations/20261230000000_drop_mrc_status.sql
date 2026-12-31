-- Medical Readiness Classification is medical information, and ATLAS keeps none.
-- Deletes the column and every value in it. Deployability is now AFT alone.
alter table soldiers drop column mrc_status;
