# Changelog

## 0.3.0

- Live spoken cues start or finish word practice. Stay on one target for as many measured attempts as the coach and learner need; no fixed end after two attempts or preset timer.
- Show target and detected sounds, IPA/ambiguous symbol mappings, per-sound scores and available stress evidence beside the score history.
- Keep the target when a measurement is unreliable. Coach completion or Skip returns to ordinary conversation.
- Continue counting Tencent request attempts but remove the fixed local 100-request cutoff. Account billing and gateway rate limits are unchanged.

## 0.2.0

- Free talk shows a score chip for every returned word in spoken order.
- Low-confidence findings are not treated as diagnoses. Clearly low scores can prompt a two-attempt Tencent mode-4 word drill with measured phone and stress evidence.
- The coach models the word; recording arms automatically after the coach event acknowledgment and a brief pause. A manual fallback and Skip are available.
- Compare only the same target in the same mode; pause free-speech assessment during a drill and then resume.
- Refreshed responsive interface and allowlisted forwarding of single-word drill targets through the password-protected gateway.
- Offline tests cover mode selection, normalization, display, stale acknowledgment handling, same-mode comparison and skip.

## 0.1.0

- GPT-Live 1.2 WebRTC dual-channel conversation.
- Tencent SOE-New free-speech scoring, optional Azure assessment.
- Acoustic feedback injected into Live session context; acknowledgment status and repeat-word score comparison.
- Local-only server, in-memory credentials and persistent 100-request trial cap.
- Portable proxy configuration, reproducible dependency lock, offline tests.
