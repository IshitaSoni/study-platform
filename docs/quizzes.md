# Quizzes: operations

## Retire a bad quiz

Students report questions with "Report this question" (one report per student per question).
To see reported questions (run in the Supabase SQL editor; never copy report reasons or
question text into logs or tickets with student data):

```sql
select r.question_id, q.quiz_id, count(*) as reports
from public.question_reports r join public.questions q on q.id = r.question_id
group by 1, 2 order by reports desc;
```

To retire a quiz (all its questions), so the next student who asks gets a newly written one:

```sql
update public.quizzes set retired_at = now() where id = '<quiz id>';
```

- Past attempts and results of a retired quiz keep working.
- A student who had opened the retired quiz can open its replacement (same section and variant)
  without using another of their 3 quizzes this week.
- Nothing is retired automatically.

## How quizzes are shared

A quiz belongs to a playlist section: `section_key` is the sha256 of "v1:" and the section's
YouTube video ids in order (`sectionKey()` in `src/features/quizzes/section-key.ts` and
`private.section_key()` in the database use the same formula). Variant 0 is the section-end
quiz; variants 1 to 9 are extra quizzes. Sections with the same videos share quizzes.
