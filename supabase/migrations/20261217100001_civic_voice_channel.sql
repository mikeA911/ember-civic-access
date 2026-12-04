-- Ember now reports phone and browser calls as channel "voice" (SDK 0.3.0),
-- naming no vendor. Earlier rows keep "telnyx". Safe to re-run.
alter table civic.events drop constraint if exists events_channel_check;
alter table civic.events add constraint events_channel_check check (channel in ('voice', 'telnyx', 'telegram', 'web'));
