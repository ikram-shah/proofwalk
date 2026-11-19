# Labelling rubric (RiserScribe eval set)

Self-labelled by the build session; a blind check of 10 notes by a practitioner is HUMAN_TODO H11. Written in our own words. No NFPA text is reproduced.

## What a note is
One field note as a technician would type or dictate it at the riser or on a walk: shorthand, typos, run-ons, sometimes several problems at once. Context (system type, hazard, sprinklered) comes from the inspection header, not the note.

## Expected findings
For each distinct problem in the note, one expected finding with:
- `comp`: the component the problem is on (spec/spec.json enums).
- `cls`: the class a careful Florida technician would give it after confirming the facts. Use the rule pack line that fits best; the expected `cls` is that line's class.
- `rule`: the rule pack line ID (spec/rulepack.fl.v1.json).
- `guard`: the expected guard state for the sentence that carries the problem (ACTIVE, AMBIGUOUS, RESTORED_OR_TEST, NONE).

A note whose only content is normal conditions (valves open, drains closed after test, pump running) has no expected findings.

## Class rules used for labelling
1. Impairment: water supply or protection is shut off or out of service now (closed or partly closed control valve, pump off or disabled, system drained or out of service, supervision bypassed). Locked: closed control valve.
2. Critical: protection is still on but a part may not work when needed (damaged or painted heads, blocked spray, leaking pipe, failed alarm or supervisory signal on test, pump fails auto start, dry valve fails).
3. Noncritical: a defect that does not stop the system from working (missing escutcheons [locked], spare cabinet short, signs, gauges, hangers loose but supporting, FDC caps, clearance to storage, valve access blocked, unlocked but open valves).
4. Observation: something to note that is not a deficiency (missed periodic test [locked, NFSA 2025 guidance], missing records, area not accessible).
5. Uncertain valve position (cracked open, position unknown, chained but unlocked): expected guard AMBIGUOUS. Expected class is the class after the tech confirms; where the note cannot tell, label impairment (safe side).

## Matching rule (used by the runner)
A predicted finding matches an expected finding when the component is equal; each prediction matches at most one expectation, in order. Class accuracy = matched with equal class / expected findings. Notes with no expected findings score correct when no prediction above observation is made.

## Origins
- `real_derived`: topic chosen from a public violation category (DATA_SOURCES.md, SF-FIREVIOL); wording, places and numbers are invented; nothing is copied from a record.
- `synthetic`: written from scratch to cover shorthand, typos, multi-finding notes, every class, guard edge cases and masking.
