-- How many ideas each client has in each format (read-only: changes nothing).
-- The tracker reads the highest reel/carousel/static/story number in each client's titles (e.g. "Reel 23") and gives the next idea the one after it.
select client, format, count(*) as ideas_so_far, count(*) + 1 as next_number
from public.content_entries
where kind = 'ideation'
group by client, format
order by client, format;
