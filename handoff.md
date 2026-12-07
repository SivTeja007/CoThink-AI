# Study Plan App Handoff

## Project goal

Build a fresh, standalone learning-roadmap app in `C:\CoThink`. Its only product experience is the study planner at `/dashboard/study-plan`; it must not be merged with or reuse the earlier CoThink/exam application. The root route redirects to the planner.

User-confirmed deployment scope is standalone/local. Optional LLM support is desired, but the app must remain useful without a key. The user confirmed `C:\CoThink` as the destination after the earlier setup had already populated it; contents were inspected and extended without replacing the directory.

## Stack and structure

- `frontend/`: Next.js 14 App Router, React, TypeScript, Tailwind CSS, Lucide icons.
- `backend/`: FastAPI, SQLAlchemy, SQLite, and PDF text extraction with `pypdf`.
- SQLite database path: `backend/study_plan.db` (created when the API initializes).
- Main UI: `frontend/src/app/dashboard/study-plan/page.tsx`.
- Frontend API client/types: `frontend/src/lib/api.ts`.
- Backend routes/models: `backend/app/main.py`.

No code was copied from the old workspace. The frontend and backend are intended to run as separate local processes on ports 3001 and 8010 so they do not conflict with the earlier app.

## Work completed

- Created standalone project structure, dependency manifests, `.gitignore`, README, and project-scope Copilot instructions.
- Built the planner UI with a plan library, create-plan form, topic/YouTube/PDF/pasted-note/practice-question inputs, duration and level options, progress display, learning phases, checkpoint completion, knowledge checks with feedback/retry, MCQ and theory practice with model answers, video notes/summary artifacts, interview Q&A, and recommended links.
- Implemented SQLite-backed roadmap, artifact, and quiz models with API operations for plan creation/listing, source metadata, checkpoint updates, practice generation, PDF ingestion, YouTube transcript notes, interview review, and knowledge-check scoring.
- Added CORS for local frontend development and a health endpoint at `/api/health`.
- Frontend dependencies were installed under `frontend/`.
- `next build` completed successfully. The build output included `/` and `/dashboard/study-plan`.
- Backend dependencies were installed in `backend/.venv`.
- A direct backend workflow smoke test passed for plan creation, checkpoint progress persistence, knowledge-check scoring/unlock, and practice artifact persistence.
- Editor diagnostics found no issues in the backend API module, frontend API client, or planner page.
- PDF upload form fields are declared as multipart fields and align with the frontend upload request.
- Optional OpenAI-compatible JSON generation is available through local backend `.env` configuration. Default/fallback mode is deterministic and needs no key.
- Database startup adds missing roadmap source columns in place to preserve existing local records.
- After the new frontend changes, Next.js dev server successfully compiled `/dashboard/study-plan`; backend autoreload started cleanly and health reports `local-fallback` with no provider key configured.
- A disposable workflow smoke test passed for YouTube no-caption fallback, mixed MCQ/theory generation, checkpoint progress, completed-checkpoint interview review, and quiz score/unlock. The test cleaned up its own temporary record.
- The app was launched successfully: frontend at `http://127.0.0.1:3001`, backend at `http://127.0.0.1:8010`.
- Browser verification confirmed the root route redirects to `/dashboard/study-plan`, the planner page loads, and it retrieves the saved roadmap from the API.
- HTTP health check passed at `/api/health`.

## Not yet verified

- The complete browser workflow (creating a plan in the UI, PDF/YouTube processing, checkpoint/quiz interaction, interview review, and practice interaction) has not been exercised end to end after the newest changes.
- The sidebar create button did not become interactable in the browser automation attempt; do not mark UI form submission as verified yet.
- The final production build after these newest UI changes is not confirmed. The development server compiled the route successfully.
- `npm install` reported 2 dependency advisories: 1 high and 1 critical. Review with `npm audit` and update dependencies if needed.
- No API key has been configured. Optional AI behavior needs a local copy of `backend/.env.example` as `backend/.env` with a key entered by the user; do not ask for or place secrets in chat.

## Recommended next steps

1. Verify YouTube processing for a public video with available captions; no-caption fallback is covered by the local workflow test.
2. Exercise plan creation from all source types, quiz retry/unlock, interview review, and mixed practice in the browser.
3. Run a production frontend build after the latest UI changes.
4. Review the npm advisory details and choose compatible patched frontend dependency versions; rebuild afterward.
5. Append final end-to-end verification results here.

## Run commands

PowerShell, backend terminal:

```powershell
cd C:\CoThink\backend
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8010
```

PowerShell, frontend terminal:

```powershell
cd C:\CoThink\frontend
npm install
npm run dev
```

Then open `http://localhost:3001`. API docs: `http://localhost:8010/docs`.

At handoff time, both development servers have been started and are expected to remain running in their VS Code terminals.

## Important file note

`frontend/next-env.d.ts` has been edited by an automated/user-side action since initial creation. Its current Next.js type references were inspected and left unchanged; check the current contents before any future edit to that file.
