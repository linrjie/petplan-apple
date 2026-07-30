# PetPlan V4 Current Boundary

Updated: 2026-07-28

## Local checks

- `npm run check:factory-local:v4` runs only local verifiable checks.
- It sets `PETPLAN_SKIP_ADB_PUSH=1` and `PETPLAN_SKIP_ADB_DEVICES=1`.
- It does not probe Android device state, install APKs, push fixtures to a phone, or validate notification delivery.

## Device checks

- `npm run check:factory:v4` is the full factory check and includes Android device state and release audit steps.
- Run the full factory check only when the user starts the real-device acceptance pass.
- `npm run audit:completion:v4` should keep `releaseReady: false` until real-device notification delivery, lock-screen visibility, Android picker behavior, and real OCR samples are manually verified.
