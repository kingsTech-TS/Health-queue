# Adding AI to the Queue

This plan covers what AI could do for the EKSU Health Center queue, what to build first, and how. It reuses the pattern from the payment receipt review: the AI **suggests**, and a person **decides**.

## What the queue already gives us

The queue data already contains what the AI features need:

| Data | Where | Used for |
|---|---|---|
| `called_at`, `completed_at` on every queue entry | `queues` collection | Measuring real service times |
| `time_per_student_minutes`, `start_datetime`, `end_datetime` | `queue_sessions` | The current fixed estimate |
| `priority` flag, which moves a student ahead of non-priority students | `join_queue_session` in `queue_service.py` | Acting on a triage suggestion |
| `complaint`, `test_required` on the lab request form | `lab_request_forms` | Input for triage |
| Missed entries (`status: "missed"`) | `queues` | Learning who is likely not to show up |
| An AI gateway already configured (`AI_GATEWAY_*` settings) | `app/core/config.py` | Calling a language model |

## What the AI will do

### 1. Predict wait times more accurately (recommended first)

**Today:** expected time = start time + (students ahead × a fixed minutes-per-student value that staff type in). If staff enter 10 minutes but each student actually takes 6, every estimate students see is wrong.

**With AI:** learn how long each student really takes from `completed_at − called_at` in past sessions, broken down by queue type and time of day. Use that learned figure instead of the fixed value. It also accounts for no-shows: if about 15% of students usually miss their turn, the queue moves about 15% faster than the raw count suggests.

- **Students see:** a more accurate "arrive by" time, and it keeps improving as more sessions are recorded.
- **Staff see:** "Average service time this week: 6.5 min (you set 10)", with a button to use the suggested value.

This needs **no language model**. It's statistics (averages, or a small regression model) over data we already store, so it's free to run, fast, and easy to explain in a project defence.



### 3. Remind students who are likely to miss their turn

Using past missed entries (for example, students who joined long before the session started, or who missed a turn before), flag students at risk of missing their turn. Send them a reminder ("You're about 5 students away, please head to the health center") by in-app notification, email or SMS. Fewer missed turns means shorter waits for everyone.

This also needs no language model. Simple rules first, and a small classifier later once there's enough history.

### 4. Help staff plan sessions

Before staff create a session, suggest settings based on history:

> "Last Monday 120 students were eligible but only 80 were seen before closing. Suggest 2 sessions of 60, or extend closing to 17:00."

It uses the number of eligible students (payment confirmed, forms done) and the learned service times from feature 1.

### 5. End-of-session summary for staff (optional)

When a session is completed, a language model writes a short summary: "86 students seen, average 7 min each, 9 missed, busiest 10:00–11:00, 3 marked urgent." This is useful for the admin dashboard, but it's a nice-to-have.

## Recommended order

| Order | Feature | Uses a language model? | Effort | Value |
|---|---|---|---|---|
| 1 | Accurate wait-time prediction | No, statistics | Low | High: every student benefits |
| 2 | Triage suggestion | Yes | Medium | High: safety |
| 3 | Missed-turn reminders | No, rules | Medium | Medium |
| 4 | Session planning suggestions | No, statistics from feature 1 | Low once feature 1 exists | Medium |
| 5 | Session summary | Yes | Low | Low |

## How to build features 1 and 2

### Feature 1: Wait-time prediction

**Backend** (`healthcenter_BD`):

1. New file `app/services/queue_insights_service.py`:
   - `async def get_service_stats(queue_type) -> dict` gets completed entries from the last 30 days that have both `called_at` and `completed_at`. It computes the median service minutes (the median ignores extreme outliers) and the missed rate (`missed / (completed + missed)`).
   - Cache the result for a few minutes, because it doesn't need to be recalculated on every request.
2. In `get_queue_status_for_student` (`queue_service.py`), add these fields to the response:
   - `predicted_minutes_per_student`: the learned median, falling back to the session's `time_per_student_minutes` when there are fewer than about 20 completed entries
   - `expected_turn_at`: start or now, whichever is later, plus the number of waiting students ahead × the predicted minutes × (1 − missed rate)
3. Add the new fields to `QueueStatusResponse` in `schemas.py`.
4. New staff endpoint `GET /api/queues/insights/{queue_type}` that returns the stats, for the staff page.

**Frontend** (this repo):

- `components/queue/QueueTiming.tsx`: use `expected_turn_at` from the API when it's present; otherwise keep the current calculation.
- `app/staff/queue/page.tsx`: show "Average service time: X min (you set Y)" in the session card, with a button that fills the configure form with the suggested value.

### Feature 2: Triage suggestion

**Backend:**

1. New file `app/services/triage_service.py`, modelled on `payment_review_service.py` (same gateway, same error handling, same "fail safe to manual review" behaviour):
   ```python
   async def suggest_triage(complaint: str, test_required: str) -> dict:
       # Returns {"status": "completed" | "error" | "unavailable",
       #          "urgency": "urgent" | "soon" | "routine",
       #          "reason": "<short explanation>",
       #          "red_flags": ["chest pain", ...]}
   ```
   The prompt must tell the model it is **assisting a nurse, not diagnosing**, and to return JSON only. If the gateway fails, or the answer isn't one of the three allowed levels, return `urgency: "routine"` with `status: "error"`, so staff see that the AI didn't run and nothing is falsely marked safe.
2. Add a **keyword safety net** that doesn't depend on the AI: if the complaint contains terms like "chest pain", "can't breathe", "unconscious", "bleeding" or "seizure", always suggest `urgent`, whatever the model says.
3. Call it when the lab request form is submitted, and store the result on the form as `ai_triage` and `ai_triage_at`.
4. Include `ai_triage` in `get_queue_entries` so the staff roster receives it.
5. New staff endpoint `POST /api/queues/sessions/{session_id}/entries/{entry_id}/prioritize`. The staff member confirms, the entry's `priority` is set, it moves ahead in the line, and the action goes in the activity log, stating whether it followed an AI suggestion.

**Frontend:**

- `app/staff/queue/page.tsx`: an urgency badge on each roster row (red "Possibly urgent" or amber "Soon"), the AI's reason in a tooltip, and a "Move to front" button that calls the prioritize endpoint.
- Students **don't see** the AI urgency. That avoids alarming them, and it stops students writing "chest pain" just to skip the line. Staff still decide.

## Rules the AI must follow

1. **Advisory only.** No AI output changes the queue order, a payment status or a medical record without a staff member acting on it. This is already the rule for payment review.
2. **Fail safe.** If the AI is down or unsure, the system behaves exactly as it does today.
3. **Health data privacy.** Complaints are health data. Under the **Nigeria Data Protection Act 2023**, tell students on the lab form that their complaint may be processed by an automated assistant to help staff prioritise care, and send only the complaint text: no name, matric number or other identifiers.
4. **Keep a record.** Store every AI suggestion and whether staff followed it. This is needed for accountability, and it makes a strong evaluation section for the project report ("the AI agreed with nurses in X% of cases").
5. **Cost.** Wait-time prediction and reminders cost nothing to run. Triage makes one short text-only model call per lab form, which is cheaper than the image-based receipt review already running.

## How to show it works (for the project report)

- **Wait-time accuracy:** compare the average error of the fixed estimate against the learned estimate, over sessions that already happened.
- **Triage agreement:** for a sample of past complaints, compare the AI's urgency with a nurse's judgement and report how often they agree, with particular attention to urgent cases the AI missed.
- **Missed-turn rate:** compare the missed rate before and after reminders are introduced.
