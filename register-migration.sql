BEGIN;
INSERT INTO documents(venue_id,name,body)
SELECT v.id, d.name,d.body FROM venues v CROSS JOIN
 (VALUES ('register.json','{"shifts":[],"events":[]}'::jsonb), ('activity.json','[]'::jsonb)) d(name,body)
ON CONFLICT DO NOTHING;
COMMIT;
