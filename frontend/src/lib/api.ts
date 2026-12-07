export type Checkpoint = { id: string; title: string; completed: boolean };
export type Phase = {
  id: string;
  name: string;
  description: string;
  week_start: number;
  week_end: number;
  checkpoints: Checkpoint[];
};
export type Resource = { title: string; kind: string; url: string };
export type Roadmap = {
  id: number;
  title: string;
  goal: string;
  duration_weeks: number;
  level: string;
  source_type: string;
  source_url: string | null;
  progress: number;
  phases: Phase[];
  resources: Resource[];
  created_at: string;
};
export type Question = {
  id: string;
  question: string;
  type?: string;
  topic?: string;
  difficulty?: string;
  options?: string[];
  correct_answer?: string;
  ideal_answer?: string;
  model_answer?: string;
  answer_guidance?: string;
  explanation?: string;
};
export type StudyNote = { section: string; text: string };
export type Artifact = {
  id: number;
  title: string;
  kind: string;
  content: (Question | StudyNote)[];
};
export type KnowledgeCheck = {
  id: string;
  checkpoint_title: string;
  questions: Question[];
};
export type QuizResult = {
  score: number;
  correct: number;
  total: number;
  unlocked_next: boolean;
  recommendation: string;
  answers: { question_id: string; correct: boolean; feedback: string }[];
};
export type InterviewReview = {
  title: string;
  questions: { question: string; answer: string; follow_up?: string }[];
};

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://127.0.0.1:8010/api';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, init);
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(body?.detail ?? `Request failed (${response.status})`);
  }
  return body as T;
}

const json = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

export const studyPlanApi = {
  list: () => request<Roadmap[]>('/roadmaps'),
  create: (input: { title: string; goal: string; duration_weeks: number; level: string; source_type?: string; source_url?: string | null; source_text?: string | null }) =>
    request<Roadmap>('/roadmaps', json(input)),
  createFromPdf: (input: { title: string; goal: string; duration_weeks: number; level: string; file: File }) => {
    const form = new FormData();
    form.set('title', input.title);
    form.set('goal', input.goal);
    form.set('duration_weeks', String(input.duration_weeks));
    form.set('level', input.level);
    form.set('file', input.file);
    return request<Roadmap>('/roadmaps/from-pdf', { method: 'POST', body: form });
  },
  updateCheckpoint: (roadmapId: number, checkpointId: string, completed: boolean) =>
    request<Roadmap>(`/roadmaps/${roadmapId}/checkpoints/${checkpointId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ completed }),
    }),
  artifacts: (roadmapId: number) => request<Artifact[]>(`/roadmaps/${roadmapId}/artifacts`),
  createPractice: (roadmapId: number, count: number, difficulty: string) =>
    request<Artifact>(`/roadmaps/${roadmapId}/practice`, json({ count, difficulty })),
  processYoutube: (roadmapId: number, url: string, mode: 'notes' | 'summary') =>
    request<Artifact>(`/roadmaps/${roadmapId}/youtube`, json({ url, mode })),
  startKnowledgeCheck: (roadmapId: number, checkpointId: string) =>
    request<KnowledgeCheck>(`/roadmaps/${roadmapId}/checkpoints/${checkpointId}/knowledge-check`, json({})),
  submitKnowledgeCheck: (roadmapId: number, quizId: string, answers: Record<string, string>) =>
    request<QuizResult>(`/roadmaps/${roadmapId}/knowledge-check/${quizId}/submit`, json({ answers })),
  interviewReview: (roadmapId: number, checkpointId: string) =>
    request<InterviewReview>(`/roadmaps/${roadmapId}/checkpoints/${checkpointId}/interview`),
};
