# Activity: making the log accurate, safe and useful

Restore point before this work: commit `526b104` (also sent as a zip).

## 1. What you actually did (`js/record.js`)
- When you set off (any Let's go choice), the trip is "out": the route, that you're out, and a recording are kept on
  the phone (`milestone-out`), so closing the app or the phone reloading it mid-walk doesn't lose them. Opening the
  app again brings the route back with Done it and Stop.
- While Follow me is on and you're out, your position is recorded (points more than ~8 m apart, accuracy better than
  40 m), saved every 30 seconds.
- Done it then fills in what you recorded: miles, moving time, climbing, the track to view later. You can switch to
  the planned route's figures instead (e.g. the phone was in a pocket with the screen off for part of it).
- Limits: a phone web app only gets positions while it's open on screen (Follow me keeps the screen awake). Gaps are
  joined in a straight line and don't count as moving time.
- Stop throws the recording away; Done it keeps it in the entry.

## 2. Two-day trips as two days
- Done it on a two-day route asks which day: Day 1, Day 2, or both. Each day is its own entry (its own date, miles,
  climbing, time and calories) so Momentum counts both days.
- After logging Day 1 you're still out: the button becomes "Done it: log Day 2".
- Both days at once (logged afterwards): the time and calories are split by each day's moving time.

## 3. Don't lose your history
- Each entry sent to Momentum also carries Milestone's own details (name, activity, track), and the whole log is
  backed up to your account (`docs`: col `milestone`, id `activity`) whenever it changes and you're signed in.
- "Restore from Momentum" in Activity brings back anything missing on this phone. It never overwrites what's here.

## 4. Do it again
- Entries logged from a planned route keep that route (the last 20). "Do it again" opens it in Plan, ready for
  Let's go. Imported GPX entries keep their Map button.

## 5. A goal
- An optional goal for the week, month or year (miles), set in Activity. The totals show progress and what's left;
  the weekly chart shows the weekly goal as a line.

## Done
All five, with the test `Activity: recording, two days, restore, do it again, goal` in `tests/run.js` (17 checks).
Two old bugs found on the way and fixed:
- Done it's time box rounded the minutes to 5 separately from the hours, so 59 minutes showed as 0 h 0 min.
- Entry ids were the time in milliseconds only; two saved together would have shared one. Now with a random part.

## To check on a phone (the tests can't)
- Recording: real GPS on a real walk, with the screen on (Follow me keeps it awake). iPhone stops giving a web app
  positions when it's locked or in the background; those stretches are joined in a straight line.
- Backup: the log is written to `docs` (col `milestone`, id `activity`). If Supabase's rules don't allow that
  column name the backup quietly doesn't happen, but Restore still brings back everything sent to Momentum.
