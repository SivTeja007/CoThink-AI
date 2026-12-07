# Study Plan

A standalone learning-roadmap app with a Next.js frontend and a FastAPI backend backed by SQLite. This project is independent of the previous workspace.

## Run locally

Backend (PowerShell):

```powershell
cd C:\CoThink\backend
py -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8010
```

Frontend (in another PowerShell terminal):

```powershell
cd C:\CoThink\frontend
npm install
npm run dev
```

Open http://localhost:3001. API docs are at http://localhost:8010/docs.

The frontend expects the API at `http://localhost:8010/api`. Override it with `NEXT_PUBLIC_API_URL` if needed. SQLite data is stored in `backend/study_plan.db`.

## Optional AI provider

The app runs without an API key and uses deterministic local content by default. To enable OpenAI-compatible generation, copy `backend/.env.example` to `backend/.env` and set `OPENAI_API_KEY` locally. `OPENAI_BASE_URL` and `OPENAI_MODEL` can point to another compatible provider/model. Never commit `.env` or paste a secret into chat. When the provider is missing or unavailable, the app falls back to local questions and study-note guidance.

YouTube processing attempts to retrieve available captions. If captions cannot be retrieved, the app saves a guided note-taking sheet and clearly indicates that it is not a transcript summary.
