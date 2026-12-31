-- Turns the join step on for the phone tests' own database (.github/workflows/mobile-e2e.yml), after the
-- other flows, which expect it off.
select public.legal_publish('terms', 'Terms of Service', E'## 1. Rules\n\nBe **kind**.');
select public.legal_publish('privacy', 'Privacy Policy', 'We keep little.');
select public.legal_set_join(true);
