-- Task lists and items were readable with just the public API key, without
-- signing in. Limit reads to signed-in users, matching what
-- 20260718010000_security_hardening.sql did for drill_events.
alter policy "task_lists_select_all" on task_lists to authenticated;
alter policy "task_items_select_all" on task_items to authenticated;
