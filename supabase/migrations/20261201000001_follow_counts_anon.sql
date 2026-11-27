-- Signed-out visitors to a public profile see follower counts too.
-- follow_counts() still returns zeros when can_see_user() is false, so private counts stay hidden.

grant execute on function public.follow_counts(uuid) to anon;
