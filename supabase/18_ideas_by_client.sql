-- How many ideas each client has in each format (read-only: changes nothing).
-- The tracker gives the next idea the number after this count, e.g. 5 reels -> the next is Reel06.
select client, format, count(*) as ideas_so_far, count(*) + 1 as next_number
from public.content_entries
where kind = 'ideation'
group by client, format
order by client, format;
