# LifeLink Blood

Full-stack web application connecting **Patients**, **Blood Donors**, **Hospitals**, and **Blood Banks**.

## Implemented Features

1. **User Registration & Login**: Role-based accounts (`patient`, `donor`, `hospital`, `blood_bank`) with encrypted passwords (`bcryptjs`) and JWT sessions.
2. **Donor Availability Status**: Donors can toggle `Available` / `Unavailable`, update blood group, last donated date, city, and GPS coordinates.
3. **Blood Bank Information & Live Inventory**: Blood banks update contact details and units for all 8 blood groups (`A+` through `O-`), searchable in the public Blood Bank Directory.
4. **Emergency Blood Requests & Location Matching**: Medical blood compatibility matching plus Haversine GPS distance calculation (with city fallback).
5. **Progressive Search Expansion**: Expands search radius `5 km → 15 km → 30 km → 50 km` manually or automatically when requests remain unmatched.
6. **In-App & SMS Notifications**: Sends real-time in-app alerts and SMS alerts (`SMS_MODE=mock` outbox log locally, or `SMS_MODE=twilio` for live SMS) plus donor Accept/Decline actions.
7. **Live Request Tracking**: Visual 4-stage progress tracker, radius progression pills, donor response summary, and chronological activity timeline.

## Tech Stack

- **Frontend**: React, TypeScript, Vite (`client/`)
- **Backend**: Node.js, Express, TypeScript (`server/`)
- **Database**: PostgreSQL (`lifelink_blood`)

## Running Locally (Windows)

1. Ensure PostgreSQL is running and `server/.env` has your `DATABASE_URL`.
2. Double-click `start-app.bat` **or** run from the `lifelink-blood/` folder:
   ```powershell
   npm.cmd run dev
   ```
3. Open **http://localhost:5173** in your browser.
