# Setup
1. Create a Supabase project. Run supabase/migrations/001_init.sql in the SQL editor.
2. Disable public signups; add users under Authentication.
3. Make a manager: update public.profiles set role='manager' where id='<user id>';
4. supabase secrets set ANTHROPIC_API_KEY=...   then   supabase functions deploy draft-message
5. Give the agent this whole folder and say: "Read AGENT.md and build it."

Note: no push/background reminders in v1; the Today screen is the reminder.
Use made-up leads for the demo.
