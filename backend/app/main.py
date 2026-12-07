from __future__ import annotations

import copy
import json
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, quote_plus, urlparse
from uuid import uuid4
from urllib.request import Request, urlopen

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from pypdf import PdfReader
from sqlalchemy import DateTime, ForeignKey, Integer, JSON, String, create_engine, select
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker


DATABASE_PATH = Path(__file__).resolve().parents[1] / "study_plan.db"
load_dotenv(Path(__file__).resolve().parents[1] / ".env")
engine = create_engine(f"sqlite:///{DATABASE_PATH.as_posix()}", connect_args={"check_same_thread": False})
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


class Roadmap(Base):
    __tablename__ = "roadmaps"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    title: Mapped[str] = mapped_column(String(180))
    goal: Mapped[str] = mapped_column(String(2000))
    duration_weeks: Mapped[int] = mapped_column(Integer)
    level: Mapped[str] = mapped_column(String(32))
    source_type: Mapped[str] = mapped_column(String(32), default="topic", server_default="topic")
    source_url: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    phases: Mapped[list[dict[str, Any]]] = mapped_column(JSON)
    resources: Mapped[list[dict[str, str]]] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))


class Artifact(Base):
    __tablename__ = "artifacts"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    roadmap_id: Mapped[int] = mapped_column(ForeignKey("roadmaps.id", ondelete="CASCADE"))
    title: Mapped[str] = mapped_column(String(180))
    kind: Mapped[str] = mapped_column(String(32))
    content: Mapped[list[dict[str, Any]]] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))


class Quiz(Base):
    __tablename__ = "quizzes"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    roadmap_id: Mapped[int] = mapped_column(ForeignKey("roadmaps.id", ondelete="CASCADE"))
    checkpoint_id: Mapped[str] = mapped_column(String(36))
    questions: Mapped[list[dict[str, Any]]] = mapped_column(JSON)
    result: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)


Base.metadata.create_all(engine)
with engine.begin() as connection:
    roadmap_columns = {column["name"] for column in connection.exec_driver_sql("PRAGMA table_info(roadmaps)").mappings()}
    if "source_type" not in roadmap_columns:
        connection.exec_driver_sql("ALTER TABLE roadmaps ADD COLUMN source_type VARCHAR(32) NOT NULL DEFAULT 'topic'")
    if "source_url" not in roadmap_columns:
        connection.exec_driver_sql("ALTER TABLE roadmaps ADD COLUMN source_url VARCHAR(1000)")
app = FastAPI(title="Study Plan API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000", "http://localhost:3001", "http://127.0.0.1:3001"],
    allow_methods=["*"],
    allow_headers=["*"],
)


def get_db():
    with SessionLocal() as db:
        yield db


class CreateRoadmap(BaseModel):
    title: str = Field(min_length=2, max_length=180)
    goal: str = Field(min_length=2, max_length=2000)
    duration_weeks: int = Field(default=8, ge=2, le=52)
    level: str = Field(default="Beginner", pattern="^(Beginner|Intermediate|Advanced)$")
    source_type: str = Field(default="topic", pattern="^(topic|youtube|pdf|text|questions)$")
    source_url: str | None = Field(default=None, max_length=1000)
    source_text: str | None = Field(default=None, max_length=12000)


class CheckpointUpdate(BaseModel):
    completed: bool


class PracticeRequest(BaseModel):
    count: int = Field(default=10, ge=5, le=30)
    difficulty: str = Field(default="Matched", max_length=32)


class QuizSubmission(BaseModel):
    answers: dict[str, str]


class YoutubeRequest(BaseModel):
    url: str = Field(min_length=8, max_length=1000)
    mode: str = Field(default="notes", pattern="^(notes|summary)$")


def optional_ai_json(prompt: str, fallback: Any) -> Any:
    mode = os.getenv("LLM_MODE", "auto").strip().lower()
    api_key = os.getenv("OPENAI_API_KEY", "").strip()
    if mode == "mock" or mode not in {"auto", "openai"} or not api_key:
        return fallback

    base_url = os.getenv("OPENAI_BASE_URL", "https://api.openai.com/v1").rstrip("/")
    model = os.getenv("OPENAI_MODEL", "gpt-4o-mini")
    payload = {
        "model": model,
        "messages": [
            {"role": "system", "content": "Return only valid JSON. Follow the requested schema exactly."},
            {"role": "user", "content": prompt},
        ],
        "response_format": {"type": "json_object"},
        "temperature": 0.4,
    }
    request = Request(
        f"{base_url}/chat/completions",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urlopen(request, timeout=30) as response:
            result = json.loads(response.read().decode("utf-8"))
        content = result["choices"][0]["message"]["content"]
        return json.loads(content)
    except Exception as exc:
        print(f"Optional AI provider unavailable; using local content fallback: {exc}")
        return fallback


def ai_provider_status() -> dict[str, str | bool]:
    configured = bool(os.getenv("OPENAI_API_KEY", "").strip()) and os.getenv("LLM_MODE", "auto").lower() != "mock"
    return {
        "mode": "openai-compatible" if configured else "local-fallback",
        "configured": configured,
        "model": os.getenv("OPENAI_MODEL", "gpt-4o-mini") if configured else "deterministic local provider",
    }


def extract_youtube_id(url: str) -> str:
    parsed = urlparse(url)
    host = parsed.netloc.lower().removeprefix("www.")
    if host == "youtu.be":
        video_id = parsed.path.strip("/").split("/")[0]
    elif host in {"youtube.com", "m.youtube.com", "music.youtube.com"}:
        query_id = parse_qs(parsed.query).get("v", [""])[0]
        path_parts = parsed.path.strip("/").split("/")
        video_id = query_id or (path_parts[1] if len(path_parts) > 1 and path_parts[0] in {"embed", "shorts", "live"} else "")
    else:
        video_id = ""
    if not video_id or len(video_id) < 6 or len(video_id) > 20:
        raise HTTPException(status_code=422, detail="Enter a valid YouTube video URL")
    return video_id


def fetch_video_transcript(video_id: str) -> str:
    try:
        from youtube_transcript_api import YouTubeTranscriptApi

        transcript = YouTubeTranscriptApi().fetch(video_id)
        return " ".join(snippet.text for snippet in transcript.snippets)[:24000]
    except Exception:
        return ""


def build_phases(title: str, goal: str, duration: int) -> list[dict[str, Any]]:
    topic = title.strip()
    phase_names = ["Build the foundations", "Learn the core ideas", "Practice in context", "Review and consolidate"]
    phase_descriptions = [
        f"Set up your learning routine and map the essentials of {topic}.",
        f"Work through the key concepts and vocabulary for {topic}.",
        f"Apply what you know to realistic exercises and examples.",
        f"Revisit weak areas and check your readiness for: {goal[:140]}",
    ]
    checkpoint_titles = [
        [f"Define your target and starting point", f"Create a glossary for {topic}"],
        [f"Study the first core concept in {topic}", f"Explain the key ideas without notes"],
        [f"Complete a focused practice set", f"Review mistakes and write takeaways"],
        [f"Take a cumulative knowledge check", f"Write your next-step study plan"],
    ]
    phase_count = min(4, max(2, duration // 2))
    phases = []
    for index in range(phase_count):
        first_week = (index * duration) // phase_count + 1
        last_week = ((index + 1) * duration) // phase_count
        phases.append({
            "id": str(uuid4()),
            "name": phase_names[index],
            "description": phase_descriptions[index],
            "week_start": first_week,
            "week_end": max(first_week, last_week),
            "checkpoints": [
                {"id": str(uuid4()), "title": label, "completed": False}
                for label in checkpoint_titles[index]
            ],
        })
    return phases


def serialize_roadmap(item: Roadmap) -> dict[str, Any]:
    checkpoints = [checkpoint for phase in item.phases for checkpoint in phase["checkpoints"]]
    completed = sum(1 for checkpoint in checkpoints if checkpoint["completed"])
    progress = round(completed / len(checkpoints) * 100) if checkpoints else 0
    return {
        "id": item.id,
        "title": item.title,
        "goal": item.goal,
        "duration_weeks": item.duration_weeks,
        "level": item.level,
        "source_type": item.source_type,
        "source_url": item.source_url,
        "progress": progress,
        "phases": item.phases,
        "resources": item.resources,
        "created_at": item.created_at.isoformat(),
    }


def find_roadmap(db: Session, roadmap_id: int) -> Roadmap:
    item = db.get(Roadmap, roadmap_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Study plan not found")
    return item


def resource_list(topic: str) -> list[dict[str, str]]:
    query = quote_plus(topic)
    return [
        {"title": f"Web articles about {topic}", "kind": "Reading", "url": f"https://www.google.com/search?q={query}+guide"},
        {"title": f"Video lessons about {topic}", "kind": "Video", "url": f"https://www.youtube.com/results?search_query={query}"},
        {"title": f"Practice exercises for {topic}", "kind": "Practice", "url": f"https://www.google.com/search?q={query}+practice+exercises"},
    ]


def local_practice_questions(topic: str, difficulty: str, count: int) -> list[dict[str, Any]]:
    questions = []
    prompts = [
        ("What is a useful first step when approaching a new {topic} problem?", "Clarify the goal and identify relevant principles"),
        ("Which habit best helps you retain a difficult {topic} concept?", "Explain it from memory, then check what you missed"),
        ("How should you respond when a {topic} practice answer is wrong?", "Review the reasoning, correct the gap, and retry"),
    ]
    for index in range(count):
        if index % 4 == 3:
            questions.append({
                "id": str(index + 1),
                "type": "theory",
                "topic": topic,
                "difficulty": difficulty,
                "question": f"In your own words, describe how you would apply {topic} to a practical problem.",
                "model_answer": f"Start by clarifying the problem and constraints, select the relevant {topic} concepts, apply them step by step, and check the result against the goal.",
                "answer_guidance": "A strong answer states the goal, names a relevant concept, explains the steps, and checks the result.",
            })
            continue
        prompt, correct = prompts[index % len(prompts)]
        distractors = [
            "Skip planning and guess at the result",
            "Use a method without checking assumptions",
            "Avoid reviewing the outcome",
        ]
        options = [correct, *distractors]
        rotation = index % len(options)
        options = options[rotation:] + options[:rotation]
        correct_letter = chr(ord("A") + options.index(correct))
        questions.append({
            "id": str(index + 1),
            "type": "multiple_choice",
            "topic": topic,
            "difficulty": difficulty,
            "question": prompt.format(topic=topic),
            "options": options,
            "correct_answer": correct_letter,
            "explanation": f"{correct}. Then review the result and adjust your approach.",
        })
    return questions


def normalize_questions(data: Any, fallback: list[dict[str, Any]]) -> list[dict[str, Any]]:
    if not isinstance(data, dict) or not isinstance(data.get("questions"), list):
        return fallback
    questions = data["questions"]
    if not questions:
        return fallback
    normalized = []
    for index, question in enumerate(questions):
        if not isinstance(question, dict) or not question.get("question"):
            return fallback
        kind = "theory" if str(question.get("type", "multiple_choice")).lower() == "theory" else "multiple_choice"
        if kind == "theory":
            normalized.append({
                **question,
                "id": str(index + 1),
                "type": kind,
                "model_answer": str(question.get("model_answer", question.get("answer_guidance", "Review the key concepts and explain your reasoning."))),
                "answer_guidance": str(question.get("answer_guidance", "Explain the steps and the reasoning behind them.")),
            })
        else:
            options = question.get("options")
            if not isinstance(options, list) or len(options) < 2:
                return fallback
            correct = str(question.get("correct_answer", "A")).upper()
            if correct not in {chr(ord("A") + option_index) for option_index in range(len(options))}:
                return fallback
            normalized.append({
                **question,
                "id": str(index + 1),
                "type": kind,
                "options": [str(option) for option in options],
                "correct_answer": correct,
                "explanation": str(question.get("explanation", "Review the concept and try another example.")),
            })
    return normalized


@app.get("/api/health")
def health():
    return {"status": "ok", "service": "study-plan-api", "content_provider": ai_provider_status()}


@app.get("/api/roadmaps")
def list_roadmaps(db: Session = Depends(get_db)):
    items = db.scalars(select(Roadmap).order_by(Roadmap.created_at.desc())).all()
    return [serialize_roadmap(item) for item in items]


@app.post("/api/roadmaps")
def create_roadmap(payload: CreateRoadmap, db: Session = Depends(get_db)):
    item = Roadmap(
        title=payload.title.strip(),
        goal=(payload.goal.strip() + (f"\n\nSource material: {payload.source_text.strip()[:12000]}" if payload.source_text and payload.source_text.strip() else ""))[:2000],
        duration_weeks=payload.duration_weeks,
        level=payload.level,
        source_type=payload.source_type,
        source_url=payload.source_url,
        phases=build_phases(payload.title, payload.goal, payload.duration_weeks),
        resources=resource_list(payload.title),
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return serialize_roadmap(item)


@app.post("/api/roadmaps/from-pdf")
async def create_roadmap_from_pdf(
    title: str = Form(...),
    goal: str = Form(...),
    duration_weeks: int = Form(8),
    level: str = Form("Beginner"),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    if file.content_type != "application/pdf":
        raise HTTPException(status_code=415, detail="Upload a PDF document")
    try:
        reader = PdfReader(file.file)
        extracted = " ".join((page.extract_text() or "") for page in reader.pages).strip()
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Could not read the PDF") from exc
    if not extracted:
        raise HTTPException(status_code=400, detail="No readable text found in this PDF")
    payload = CreateRoadmap(title=title, goal=goal, duration_weeks=duration_weeks, level=level, source_type="pdf", source_text=extracted[:12000])
    return create_roadmap(payload, db)


@app.get("/api/roadmaps/{roadmap_id}")
def get_roadmap(roadmap_id: int, db: Session = Depends(get_db)):
    return serialize_roadmap(find_roadmap(db, roadmap_id))


@app.post("/api/roadmaps/{roadmap_id}/youtube")
def process_youtube(roadmap_id: int, payload: YoutubeRequest, db: Session = Depends(get_db)):
    roadmap = find_roadmap(db, roadmap_id)
    video_id = extract_youtube_id(payload.url)
    transcript = fetch_video_transcript(video_id)
    if transcript:
        fallback_content = {
            "title": f"{payload.mode.title()} for {roadmap.title}",
            "content": [
                {"section": "Transcript notes", "text": transcript[:5000]},
                {"section": "Study connection", "text": f"Connect the video's examples to your goal: {roadmap.goal[:500]}"},
            ],
        }
        generated = optional_ai_json(
            f"Create {payload.mode} notes grounded only in this video transcript. Return JSON with keys title and content; content is an array of objects with section and text.\n\nTranscript:\n{transcript[:16000]}",
            fallback_content,
        )
        content = generated.get("content") if isinstance(generated, dict) else None
        title = generated.get("title", fallback_content["title"]) if isinstance(generated, dict) else fallback_content["title"]
        if not isinstance(content, list) or not content:
            content = fallback_content["content"]
    else:
        title = f"Local study guide for {roadmap.title}"
        content = [
            {"section": "Video link", "text": payload.url},
            {"section": "Before watching", "text": f"Keep this goal in mind: {roadmap.goal[:500]}"},
            {"section": "Watch and capture", "text": "Write down the main claim, three important ideas, one worked example, and any question you want to revisit. Automatic captions were unavailable, so these notes do not claim to summarize the video's spoken content."},
            {"section": "After watching", "text": f"Explain one idea from the video in your own words and connect it to {roadmap.title}. Add a timestamp for anything you want to review."},
        ]
    artifact = Artifact(
        roadmap_id=roadmap.id,
        title=title[:180],
        kind="video_notes" if payload.mode == "notes" else "video_summary",
        content=content,
    )
    db.add(artifact)
    db.commit()
    db.refresh(artifact)
    return {"id": artifact.id, "title": artifact.title, "kind": artifact.kind, "content": artifact.content}


@app.patch("/api/roadmaps/{roadmap_id}/checkpoints/{checkpoint_id}")
def update_checkpoint(roadmap_id: int, checkpoint_id: str, payload: CheckpointUpdate, db: Session = Depends(get_db)):
    item = find_roadmap(db, roadmap_id)
    phases = copy.deepcopy(item.phases)
    found = False
    for phase in phases:
        for checkpoint in phase["checkpoints"]:
            if checkpoint["id"] == checkpoint_id:
                checkpoint["completed"] = payload.completed
                found = True
    if not found:
        raise HTTPException(status_code=404, detail="Checkpoint not found")
    item.phases = phases
    db.commit()
    db.refresh(item)
    return serialize_roadmap(item)


@app.post("/api/roadmaps/{roadmap_id}/practice")
def generate_practice(roadmap_id: int, payload: PracticeRequest, db: Session = Depends(get_db)):
    roadmap = find_roadmap(db, roadmap_id)
    topic = roadmap.title
    fallback = local_practice_questions(topic, payload.difficulty, payload.count)
    generated = optional_ai_json(
        f"Create exactly {payload.count} varied study questions about {topic} at {payload.difficulty} difficulty. Include multiple_choice and theory questions. Return JSON {{\"questions\":[...]}}. Each multiple_choice item needs question, type, 4 options, correct_answer letter, and explanation. Each theory item needs question, type, model_answer, and answer_guidance.",
        {"questions": fallback},
    )
    questions = normalize_questions(generated, fallback)[:payload.count]
    while len(questions) < payload.count:
        questions.append(fallback[len(questions)])
    artifact = Artifact(roadmap_id=roadmap.id, title=f"{payload.count} practice questions", kind="practice", content=questions)
    db.add(artifact)
    db.commit()
    db.refresh(artifact)
    return {"id": artifact.id, "title": artifact.title, "kind": artifact.kind, "content": artifact.content}


@app.get("/api/roadmaps/{roadmap_id}/artifacts")
def list_artifacts(roadmap_id: int, db: Session = Depends(get_db)):
    find_roadmap(db, roadmap_id)
    items = db.scalars(select(Artifact).where(Artifact.roadmap_id == roadmap_id).order_by(Artifact.id.desc())).all()
    return [{"id": item.id, "title": item.title, "kind": item.kind, "content": item.content} for item in items]


@app.post("/api/roadmaps/{roadmap_id}/checkpoints/{checkpoint_id}/knowledge-check")
def start_knowledge_check(roadmap_id: int, checkpoint_id: str, db: Session = Depends(get_db)):
    roadmap = find_roadmap(db, roadmap_id)
    checkpoint = next((checkpoint for phase in roadmap.phases for checkpoint in phase["checkpoints"] if checkpoint["id"] == checkpoint_id), None)
    if checkpoint is None:
        raise HTTPException(status_code=404, detail="Checkpoint not found")
    fallback = {"questions": [
        {"question": f"What is the best first step for {checkpoint['title'].lower()}?", "options": ["Clarify the objective", "Memorize unrelated facts", "Skip the fundamentals", "Avoid practice"], "correct_answer": "A", "ideal_answer": "Clarify the objective and connect it to the core concepts."},
        {"question": "How can you check whether your understanding is solid?", "options": ["Explain it in your own words", "Only reread the same page", "Ignore uncertainty", "Move on without review"], "correct_answer": "A", "ideal_answer": "Explain the idea without notes and test it with an example."},
        {"question": "What should you do after a practice mistake?", "options": ["Review the reasoning and retry", "Hide the result", "Repeat the same guess", "Stop studying"], "correct_answer": "A", "ideal_answer": "Find the source of the mistake, note the correction, and retry."},
    ]}
    generated = optional_ai_json(
        f"Write three multiple-choice knowledge-check questions for this checkpoint: {checkpoint['title']}. Return JSON with questions, each containing question, four options, correct_answer letter, and ideal_answer. Keep content grounded in the plan topic {roadmap.title}.",
        fallback,
    )
    questions = normalize_questions(generated, fallback["questions"])
    if len(questions) < 2:
        questions = normalize_questions(fallback, fallback)
    for index, question in enumerate(questions):
        question["id"] = f"q{index + 1}"
    quiz = Quiz(roadmap_id=roadmap.id, checkpoint_id=checkpoint_id, questions=questions)
    db.add(quiz)
    db.commit()
    return {"id": quiz.id, "checkpoint_title": checkpoint["title"], "questions": questions}


@app.get("/api/roadmaps/{roadmap_id}/checkpoints/{checkpoint_id}/interview")
def interview_review(roadmap_id: int, checkpoint_id: str, db: Session = Depends(get_db)):
    roadmap = find_roadmap(db, roadmap_id)
    checkpoint = next((checkpoint for phase in roadmap.phases for checkpoint in phase["checkpoints"] if checkpoint["id"] == checkpoint_id), None)
    if checkpoint is None:
        raise HTTPException(status_code=404, detail="Checkpoint not found")
    if not checkpoint["completed"]:
        raise HTTPException(status_code=409, detail="Complete this checkpoint before opening interview review")
    fallback = {"questions": [
        {"question": f"What are the key ideas behind {checkpoint['title'].lower()}?", "answer": f"Start with the objective, explain the core {roadmap.title} concepts, and show how they fit together.", "follow_up": "Can you give a concrete example?"},
        {"question": "How would you apply this knowledge to an unfamiliar problem?", "answer": "Clarify the constraints, choose a relevant principle, explain your steps, and verify the outcome.", "follow_up": "What assumption would you check first?"},
        {"question": "What common mistake should a learner watch for?", "answer": "Rushing past the fundamentals or skipping a check of the final result can hide misunderstandings.", "follow_up": "How would you detect that mistake early?"},
    ]}
    generated = optional_ai_json(
        f"Create three concise interview questions and strong model answers about {checkpoint['title']} within {roadmap.title}. Return JSON with a questions array of question, answer, and follow_up.",
        fallback,
    )
    questions = generated.get("questions") if isinstance(generated, dict) else None
    if not isinstance(questions, list) or not questions:
        questions = fallback["questions"]
    return {"title": f"Interview review: {checkpoint['title']}", "questions": questions}


@app.post("/api/roadmaps/{roadmap_id}/knowledge-check/{quiz_id}/submit")
def submit_knowledge_check(roadmap_id: int, quiz_id: str, payload: QuizSubmission, db: Session = Depends(get_db)):
    roadmap = find_roadmap(db, roadmap_id)
    quiz = db.get(Quiz, quiz_id)
    if quiz is None or quiz.roadmap_id != roadmap.id:
        raise HTTPException(status_code=404, detail="Knowledge check not found")
    answers = []
    correct = 0
    for question in quiz.questions:
        answer = payload.answers.get(question["id"], "")
        is_correct = answer == question["correct_answer"]
        correct += int(is_correct)
        answers.append({"question_id": question["id"], "correct": is_correct, "feedback": "Correct. Keep going." if is_correct else f"Review this idea: {question['ideal_answer']}"})
    score = round(correct / len(quiz.questions) * 100)
    unlocked = score >= 67
    if unlocked:
        phases = copy.deepcopy(roadmap.phases)
        for phase in phases:
            for checkpoint in phase["checkpoints"]:
                if checkpoint["id"] == quiz.checkpoint_id:
                    checkpoint["completed"] = True
        roadmap.phases = phases
    result = {"score": score, "correct": correct, "total": len(quiz.questions), "unlocked_next": unlocked, "recommendation": "Checkpoint complete. Continue to the next item." if unlocked else "Review the feedback, then retry this check.", "answers": answers}
    quiz.result = result
    db.commit()
    return result
