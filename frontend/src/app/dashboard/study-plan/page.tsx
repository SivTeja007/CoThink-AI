'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Circle,
  Clock3,
  FileText,
  Leaf,
  LoaderCircle,
  Plus,
  Sparkles,
  Target,
  X,
} from 'lucide-react';
import {
  Artifact,
  InterviewReview,
  KnowledgeCheck,
  QuizResult,
  Roadmap,
  studyPlanApi,
} from '@/lib/api';

const durationOptions = [4, 6, 8, 12, 16, 24];
const levels = ['Beginner', 'Intermediate', 'Advanced'];

export default function StudyPlanPage() {
  const [plans, setPlans] = useState<Roadmap[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [artifacts, setArtifacts] = useState<Artifact[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [goal, setGoal] = useState('');
  const [notes, setNotes] = useState('');
  const [sourceKind, setSourceKind] = useState<'topic' | 'youtube' | 'pdf' | 'text' | 'questions'>('topic');
  const [sourceUrl, setSourceUrl] = useState('');
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [duration, setDuration] = useState(8);
  const [level, setLevel] = useState('Beginner');
  const [practiceCount, setPracticeCount] = useState(10);
  const [practiceDifficulty, setPracticeDifficulty] = useState('Matched');
  const [activeQuiz, setActiveQuiz] = useState<KnowledgeCheck | null>(null);
  const [quizAnswers, setQuizAnswers] = useState<Record<string, string>>({});
  const [quizResult, setQuizResult] = useState<QuizResult | null>(null);
  const [practiceAnswers, setPracticeAnswers] = useState<Record<string, string>>({});
  const [revealedPractice, setRevealedPractice] = useState<Record<string, boolean>>({});
  const [practiceDrafts, setPracticeDrafts] = useState<Record<string, string>>({});
  const [busyCheckpoint, setBusyCheckpoint] = useState<string | null>(null);
  const [videoUrl, setVideoUrl] = useState('');
  const [youtubeMode, setYoutubeMode] = useState<'notes' | 'summary'>('notes');
  const [interviewReview, setInterviewReview] = useState<InterviewReview | null>(null);

  const activePlan = useMemo(() => plans.find((plan) => plan.id === activeId) ?? null, [plans, activeId]);

  useEffect(() => {
    studyPlanApi.list()
      .then((items) => {
        setPlans(items);
        if (items.length) setActiveId(items[0].id);
      })
      .catch((reason: Error) => setError(reason.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (activeId === null) {
      setArtifacts([]);
      return;
    }
    studyPlanApi.artifacts(activeId)
      .then(setArtifacts)
      .catch(() => setArtifacts([]));
    setActiveQuiz(null);
    setQuizResult(null);
  }, [activeId]);

  const refreshPlan = async (id: number) => {
    const items = await studyPlanApi.list();
    setPlans(items);
    if (items.some((item) => item.id === id)) setActiveId(id);
  };

  const createPlan = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!title.trim() || !goal.trim()) {
      setError('Add a plan name and a learning goal to continue.');
      return;
    }
    if (sourceKind === 'pdf' && !sourceFile) {
      setError('Choose a PDF syllabus or set of notes first.');
      return;
    }
    if (sourceKind === 'youtube' && !sourceUrl.trim()) {
      setError('Add the YouTube video URL for this plan.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const finalGoal = goal.trim();
      const plan = sourceKind === 'pdf' && sourceFile
        ? await studyPlanApi.createFromPdf({ title: title.trim(), goal: finalGoal, duration_weeks: duration, level, file: sourceFile })
        : await studyPlanApi.create({
            title: title.trim(),
            goal: finalGoal,
            duration_weeks: duration,
            level,
            source_type: sourceKind,
            source_url: sourceKind === 'youtube' ? sourceUrl.trim() : null,
            source_text: sourceKind === 'text' || sourceKind === 'questions' ? notes.trim() || null : null,
          });
      if (sourceKind === 'youtube') {
        await studyPlanApi.processYoutube(plan.id, sourceUrl.trim(), youtubeMode);
        setVideoUrl(sourceUrl.trim());
      }
      setPlans((current) => [plan, ...current]);
      setActiveId(plan.id);
      setShowCreate(false);
      setTitle('');
      setGoal('');
      setNotes('');
      setSourceUrl('');
      setSourceFile(null);
      setSourceKind('topic');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not create the study plan.');
    } finally {
      setSaving(false);
    }
  };

  const toggleCheckpoint = async (checkpointId: string, completed: boolean) => {
    if (!activePlan) return;
    setBusyCheckpoint(checkpointId);
    setError('');
    try {
      const updated = await studyPlanApi.updateCheckpoint(activePlan.id, checkpointId, !completed);
      setPlans((current) => current.map((plan) => plan.id === updated.id ? updated : plan));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not update progress.');
    } finally {
      setBusyCheckpoint(null);
    }
  };

  const createPractice = async () => {
    if (!activePlan) return;
    setSaving(true);
    setError('');
    try {
      const artifact = await studyPlanApi.createPractice(activePlan.id, practiceCount, practiceDifficulty);
      setArtifacts((current) => [artifact, ...current]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not create practice questions.');
    } finally {
      setSaving(false);
    }
  };

  const startKnowledgeCheck = async (checkpointId: string) => {
    if (!activePlan) return;
    setSaving(true);
    setError('');
    try {
      const quiz = await studyPlanApi.startKnowledgeCheck(activePlan.id, checkpointId);
      setActiveQuiz(quiz);
      setQuizAnswers({});
      setQuizResult(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not start the knowledge check.');
    } finally {
      setSaving(false);
    }
  };

  const openInterviewReview = async (checkpointId: string) => {
    if (!activePlan) return;
    setSaving(true);
    setError('');
    try {
      setInterviewReview(await studyPlanApi.interviewReview(activePlan.id, checkpointId));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load interview review.');
    } finally {
      setSaving(false);
    }
  };

  const processVideo = async () => {
    if (!activePlan || !videoUrl.trim()) {
      setError('Add a YouTube video URL first.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await studyPlanApi.processYoutube(activePlan.id, videoUrl.trim(), youtubeMode);
      setArtifacts(await studyPlanApi.artifacts(activePlan.id));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not process this YouTube URL.');
    } finally {
      setSaving(false);
    }
  };

  const submitKnowledgeCheck = async () => {
    if (!activePlan || !activeQuiz) return;
    if (activeQuiz.questions.some((question) => !quizAnswers[question.id])) {
      setError('Answer each question before submitting the check.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const result = await studyPlanApi.submitKnowledgeCheck(activePlan.id, activeQuiz.id, quizAnswers);
      setQuizResult(result);
      if (result.unlocked_next) await refreshPlan(activePlan.id);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not score this knowledge check.');
    } finally {
      setSaving(false);
    }
  };

  const completedCount = activePlan?.phases.flatMap((phase) => phase.checkpoints).filter((checkpoint) => checkpoint.completed).length ?? 0;
  const totalCount = activePlan?.phases.flatMap((phase) => phase.checkpoints).length ?? 0;

  return (
    <div className="min-h-screen bg-paper text-ink">
      <header className="flex h-[72px] items-center justify-between border-b border-[#e4e6df] bg-[#fbfbf7] px-5 md:px-9">
        <a href="/dashboard/study-plan" className="flex items-center gap-3" aria-label="Study Plan home">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-leaf text-white"><Leaf size={19} /></span>
          <span>
            <span className="block font-display text-[19px] leading-5">Fieldnote</span>
            <span className="mt-1 block text-[9px] font-semibold uppercase tracking-[0.18em] text-[#758078]">Study, with intention</span>
          </span>
        </a>
        <div className="flex items-center gap-3 text-xs text-[#68756d]">
          <span className="hidden sm:inline">Your personal learning space</span>
          <span className="grid h-9 w-9 place-items-center rounded-full bg-[#e6ede6] font-semibold text-leaf">S</span>
        </div>
      </header>

      <div className="mx-auto grid min-h-[calc(100vh-72px)] max-w-[1500px] grid-cols-1 lg:grid-cols-[286px_minmax(0,1fr)]">
        <aside className="border-b border-[#e1e4dc] bg-[#f0f1e9] p-5 lg:border-b-0 lg:border-r lg:p-6">
          <div className="mb-7 flex items-center justify-between">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#7b877e]">Your library</div>
              <div className="mt-1 text-sm font-medium">Study plans</div>
            </div>
            <button onClick={() => { setShowCreate((value) => !value); setError(''); }} className="grid h-9 w-9 place-items-center rounded-lg border border-[#d4dbd2] bg-white text-leaf transition hover:border-leaf" aria-label="Create a study plan" title="Create a study plan">
              {showCreate ? <X size={17} /> : <Plus size={17} />}
            </button>
          </div>
          <div className="space-y-2">
            {loading ? <div className="flex items-center gap-2 py-3 text-xs text-[#758078]"><LoaderCircle className="animate-spin" size={14} />Loading your plans</div> : null}
            {!loading && plans.length === 0 ? <p className="rounded-lg border border-dashed border-[#cbd3ca] px-3 py-4 text-xs leading-5 text-[#6e7c72]">Your first plan will live here. Start with a subject, an exam, or a skill you want to build.</p> : null}
            {plans.map((plan) => (
              <button key={plan.id} onClick={() => setActiveId(plan.id)} className={`w-full rounded-lg border p-3 text-left transition ${activeId === plan.id ? 'border-[#a9bead] bg-white shadow-sm' : 'border-transparent hover:border-[#d3dbd1] hover:bg-[#f8f8f3]'}`}>
                <span className="block truncate text-sm font-semibold text-ink">{plan.title}</span>
                <span className="mt-1.5 flex items-center justify-between text-[11px] text-[#78837a]">
                  <span>{plan.duration_weeks} weeks · {plan.level}</span><span>{plan.progress}%</span>
                </span>
                <span className="mt-2 block h-1 overflow-hidden rounded-full bg-[#e8ebe4]"><span className="block h-full rounded-full bg-leaf" style={{ width: `${plan.progress}%` }} /></span>
              </button>
            ))}
          </div>
          <div className="mt-9 border-t border-[#d9ded6] pt-5">
            <div className="flex items-center gap-2 text-xs font-medium text-[#68756d]"><Target size={14} />A good pace is a sustainable pace.</div>
            <p className="mt-2 text-[11px] leading-5 text-[#879188]">Small, repeatable sessions make a stronger plan than a perfect schedule.</p>
          </div>
        </aside>

        <main className="min-w-0 px-4 py-6 md:px-8 md:py-9 lg:px-11">
          <div className="mx-auto max-w-[1000px]">
            <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
              <div>
                <div className="mb-2 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.18em] text-leaf"><span className="h-1.5 w-1.5 rounded-full bg-coral" />Personal learning plan</div>
                <h1 className="font-display text-[32px] leading-tight md:text-[40px]">Make room to learn.</h1>
                <p className="mt-2 max-w-xl text-sm leading-6 text-[#68756d]">Turn a learning goal into steady steps, and see your progress take shape.</p>
              </div>
              {!showCreate && <button onClick={() => { setShowCreate(true); setError(''); }} className="inline-flex h-10 items-center gap-2 rounded-lg bg-leaf px-4 text-sm font-semibold text-white transition hover:bg-[#285c4b]"><Plus size={16} />New plan</button>}
            </div>

            {error && <div role="alert" className="mb-5 flex items-start justify-between gap-4 rounded-lg border border-[#ecc3b7] bg-[#fff4ef] px-4 py-3 text-sm text-[#8d4e3b]"><span>{error}</span><button onClick={() => setError('')} aria-label="Dismiss message"><X size={16} /></button></div>}

            {showCreate && (
              <section className="mb-8 border-y border-[#dce1d8] bg-[#fbfbf7] py-6 md:px-6">
                <div className="mb-5 flex items-start justify-between gap-4">
                  <div><div className="text-[10px] font-bold uppercase tracking-[0.16em] text-coral">Start with the why</div><h2 className="mt-1 font-display text-2xl">Create a study plan</h2></div>
                  <button onClick={() => setShowCreate(false)} className="grid h-8 w-8 place-items-center rounded-md text-[#7b877e] hover:bg-[#edf0e9]" aria-label="Close form"><X size={17} /></button>
                </div>
                <form onSubmit={createPlan} className="grid gap-4 md:grid-cols-2">
                  <label className="text-xs font-semibold text-[#56655c]">Plan name
                    <input required value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Data structures interview prep" className="mt-1.5 h-11 w-full rounded-md border border-[#d8ded5] bg-white px-3 text-sm font-normal text-ink placeholder:text-[#a0a9a0]" />
                  </label>
                  <label className="text-xs font-semibold text-[#56655c]">Starting point
                    <select value={sourceKind} onChange={(event) => setSourceKind(event.target.value as typeof sourceKind)} className="mt-1.5 h-11 w-full rounded-md border border-[#d8ded5] bg-white px-3 text-sm font-normal text-ink">
                      <option value="topic">A topic or skill</option><option value="youtube">A YouTube video</option><option value="pdf">PDF syllabus or notes</option><option value="text">Pasted notes or syllabus</option><option value="questions">Practice or test questions</option>
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-[#56655c] md:col-span-2">What would you like to achieve?
                    <textarea required value={goal} onChange={(event) => setGoal(event.target.value)} placeholder="Describe your target, deadline, or the areas you want to improve." className="mt-1.5 min-h-[88px] w-full resize-y rounded-md border border-[#d8ded5] bg-white px-3 py-2.5 text-sm font-normal leading-5 text-ink placeholder:text-[#a0a9a0]" />
                  </label>
                  {sourceKind === 'youtube' && <>
                    <label className="text-xs font-semibold text-[#56655c] md:col-span-2">YouTube video URL
                      <input required type="url" value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} placeholder="https://www.youtube.com/watch?v=..." className="mt-1.5 h-11 w-full rounded-md border border-[#d8ded5] bg-white px-3 text-sm font-normal text-ink placeholder:text-[#a0a9a0]" />
                    </label>
                    <label className="text-xs font-semibold text-[#56655c]">Video output
                      <select value={youtubeMode} onChange={(event) => setYoutubeMode(event.target.value as 'notes' | 'summary')} className="mt-1.5 h-11 w-full rounded-md border border-[#d8ded5] bg-white px-3 text-sm font-normal text-ink"><option value="notes">Detailed notes</option><option value="summary">Short summary</option></select>
                    </label>
                  </>}
                  {(sourceKind === 'text' || sourceKind === 'questions') && <label className="text-xs font-semibold text-[#56655c] md:col-span-2">{sourceKind === 'questions' ? 'Paste practice or test questions' : 'Paste notes or syllabus'}
                    <textarea value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Paste the material you want to use as context." className="mt-1.5 min-h-[90px] w-full resize-y rounded-md border border-[#d8ded5] bg-white px-3 py-2.5 text-sm font-normal leading-5 text-ink placeholder:text-[#a0a9a0]" />
                  </label>}
                  {sourceKind === 'pdf' && <label className="text-xs font-semibold text-[#56655c] md:col-span-2">PDF file
                    <span className="mt-1.5 flex min-h-12 items-center gap-3 rounded-md border border-dashed border-[#bdc9bc] bg-white px-3 py-2 text-sm font-normal text-[#68756d]"><FileText size={17} className="shrink-0 text-leaf" /><input type="file" accept="application/pdf" onChange={(event) => setSourceFile(event.target.files?.[0] ?? null)} className="min-w-0 flex-1 text-xs file:mr-3 file:rounded file:border-0 file:bg-[#edf2eb] file:px-3 file:py-2 file:text-xs file:font-semibold file:text-leaf" />{sourceFile && <span className="max-w-32 truncate text-[11px]">{sourceFile.name}</span>}</span>
                  </label>}
                  <label className="text-xs font-semibold text-[#56655c]">Timeframe
                    <select value={duration} onChange={(event) => setDuration(Number(event.target.value))} className="mt-1.5 h-11 w-full rounded-md border border-[#d8ded5] bg-white px-3 text-sm font-normal text-ink">{durationOptions.map((weeks) => <option key={weeks} value={weeks}>{weeks} weeks</option>)}</select>
                  </label>
                  <label className="text-xs font-semibold text-[#56655c]">Current level
                    <select value={level} onChange={(event) => setLevel(event.target.value)} className="mt-1.5 h-11 w-full rounded-md border border-[#d8ded5] bg-white px-3 text-sm font-normal text-ink">{levels.map((item) => <option key={item}>{item}</option>)}</select>
                  </label>
                  <div className="flex items-center justify-end gap-3 pt-1 md:col-span-2">
                    <button type="button" onClick={() => setShowCreate(false)} className="rounded-md px-3 py-2 text-sm font-medium text-[#67756b] hover:bg-[#edf0e9]">Cancel</button>
                    <button disabled={saving} className="inline-flex h-10 items-center gap-2 rounded-md bg-ink px-4 text-sm font-semibold text-white hover:bg-[#2b3c34] disabled:opacity-60">{saving ? <LoaderCircle size={16} className="animate-spin" /> : <Sparkles size={15} />}{saving ? 'Building your plan' : 'Build my plan'}</button>
                  </div>
                </form>
              </section>
            )}

            {loading ? <div className="grid min-h-64 place-items-center text-sm text-[#78837a]"><span className="inline-flex items-center gap-2"><LoaderCircle size={17} className="animate-spin" />Opening your learning space</span></div> : null}
            {!loading && !activePlan && !showCreate && (
              <section className="grid min-h-[420px] place-items-center border-y border-[#dce1d8] px-5 text-center">
                <div className="max-w-md">
                  <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[#e3ece2] text-leaf"><BookOpen size={23} /></div>
                  <h2 className="mt-5 font-display text-2xl">A fresh page, a clear direction.</h2>
                  <p className="mt-2 text-sm leading-6 text-[#6e7c72]">Choose one subject or skill to begin. Your plan will turn it into phases, practice, and check-ins.</p>
                  <button onClick={() => setShowCreate(true)} className="mt-5 inline-flex h-10 items-center gap-2 rounded-md bg-leaf px-4 text-sm font-semibold text-white hover:bg-[#285c4b]"><Plus size={16} />Create your first plan</button>
                </div>
              </section>
            )}

            {!loading && activePlan && (
              <>
                <section className="relative overflow-hidden border-y border-[#dce1d8] bg-[#e7eee5] px-5 py-6 md:px-7 md:py-7">
                  <div className="pointer-events-none absolute -right-10 -top-16 h-56 w-56 rounded-full border-[34px] border-white/35" />
                  <div className="relative grid gap-6 md:grid-cols-[minmax(0,1fr)_230px] md:items-end">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold uppercase tracking-[0.15em] text-leaf"><span>{activePlan.level}</span><span className="h-1 w-1 rounded-full bg-coral" /><span>{activePlan.duration_weeks} week plan</span></div>
                      <h2 className="mt-2 max-w-2xl break-words font-display text-[28px] leading-tight md:text-[34px]">{activePlan.title}</h2>
                      <p className="mt-2 max-w-2xl text-sm leading-6 text-[#5f6e64]">{activePlan.goal.split('\n')[0]}</p>
                    </div>
                    <div className="rounded-lg border border-white/70 bg-[#f7f8f2]/75 p-4">
                      <div className="mb-2 flex items-center justify-between text-xs"><span className="font-semibold text-[#53645a]">Plan progress</span><strong className="text-ink">{activePlan.progress}%</strong></div>
                      <div className="h-2 overflow-hidden rounded-full bg-[#dce5da]"><div className="h-full rounded-full bg-leaf transition-all" style={{ width: `${activePlan.progress}%` }} /></div>
                      <div className="mt-2 text-[10px] text-[#758078]">{completedCount} of {totalCount} checkpoints complete</div>
                    </div>
                  </div>
                </section>

                <section className="mt-8">
                  <div className="mb-4 flex items-end justify-between gap-3">
                    <div><div className="text-[10px] font-bold uppercase tracking-[0.16em] text-coral">The path ahead</div><h3 className="mt-1 font-display text-2xl">Learning phases</h3></div>
                    <span className="inline-flex items-center gap-1.5 text-[11px] text-[#78837a]"><Clock3 size={13} />{activePlan.duration_weeks} weeks</span>
                  </div>
                  <div className="divide-y divide-[#e2e5de] border-y border-[#dce1d8]">
                    {activePlan.phases.map((phase, index) => {
                      const phaseDone = phase.checkpoints.filter((checkpoint) => checkpoint.completed).length;
                      return <article key={phase.id} className="grid gap-3 py-5 sm:grid-cols-[48px_minmax(0,1fr)_auto] sm:gap-4">
                        <div className="grid h-10 w-10 place-items-center rounded-xl bg-[#e7ece4] font-display text-lg text-leaf">{String(index + 1).padStart(2, '0')}</div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><h4 className="font-semibold text-ink">{phase.name}</h4><span className="text-[10px] font-medium uppercase tracking-wide text-[#88938a]">Weeks {phase.week_start}–{phase.week_end}</span></div>
                          <p className="mt-1 text-xs leading-5 text-[#778279]">{phase.description}</p>
                          <div className="mt-3 space-y-1.5">
                            {phase.checkpoints.map((checkpoint) => <div key={checkpoint.id} className="flex items-center gap-2.5 rounded-md py-1">
                              <button onClick={() => toggleCheckpoint(checkpoint.id, checkpoint.completed)} disabled={busyCheckpoint === checkpoint.id} aria-label={`${checkpoint.completed ? 'Mark incomplete' : 'Mark complete'}: ${checkpoint.title}`} className="grid h-6 w-6 shrink-0 place-items-center text-leaf disabled:opacity-50">{busyCheckpoint === checkpoint.id ? <LoaderCircle size={17} className="animate-spin" /> : checkpoint.completed ? <CheckCircle2 size={18} /> : <Circle size={18} className="text-[#aeb9af]" />}</button>
                              <span className={`min-w-0 flex-1 text-sm ${checkpoint.completed ? 'text-[#89948a] line-through' : 'text-[#46564b]'}`}>{checkpoint.title}</span>
                              {checkpoint.completed
                                ? <button onClick={() => openInterviewReview(checkpoint.id)} disabled={saving} className="shrink-0 rounded-md border border-[#d6ddd4] px-2.5 py-1.5 text-[10px] font-semibold text-leaf hover:border-leaf hover:bg-white disabled:opacity-50">Interview Q&amp;A</button>
                                : <button onClick={() => startKnowledgeCheck(checkpoint.id)} disabled={saving} className="shrink-0 rounded-md border border-[#d6ddd4] px-2.5 py-1.5 text-[10px] font-semibold text-leaf hover:border-leaf hover:bg-white disabled:opacity-50">Check knowledge</button>}
                            </div>)}
                          </div>
                        </div>
                        <span className="self-start text-[10px] font-medium text-[#89948a] sm:pt-1">{phaseDone}/{phase.checkpoints.length}</span>
                      </article>;
                    })}
                  </div>
                </section>

                {activeQuiz && <section className="mt-8 border-y border-[#dce1d8] bg-[#fbfbf7] px-4 py-5 md:px-6">
                  <div className="mb-5 flex items-start justify-between gap-3">
                    <div><div className="text-[10px] font-bold uppercase tracking-[0.16em] text-coral">Quick knowledge check</div><h3 className="mt-1 font-display text-xl">{activeQuiz.checkpoint_title}</h3></div>
                    <button onClick={() => { setActiveQuiz(null); setQuizResult(null); }} className="grid h-8 w-8 place-items-center rounded-md text-[#7b877e] hover:bg-[#edf0e9]" aria-label="Close knowledge check"><X size={16} /></button>
                  </div>
                  <div className="space-y-5">
                    {activeQuiz.questions.map((question, index) => <div key={question.id}>
                      <div className="mb-2 flex gap-2 text-sm font-semibold"><span className="text-coral">{String(index + 1).padStart(2, '0')}</span><span>{question.question}</span></div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {(question.options ?? []).map((option, optionIndex) => {
                          const letter = String.fromCharCode(65 + optionIndex);
                          const isChosen = quizAnswers[question.id] === letter;
                          const correct = quizResult?.answers.find((answer) => answer.question_id === question.id)?.correct;
                          const isCorrectOption = quizResult && letter === question.correct_answer;
                          const style = quizResult ? isCorrectOption ? 'border-[#86ae93] bg-[#edf6ee] text-[#315d42]' : isChosen ? 'border-[#dca391] bg-[#fff1ec] text-[#8d4e3b]' : 'border-[#e2e5de] text-[#879188]' : isChosen ? 'border-leaf bg-[#edf3ec] text-leaf' : 'border-[#dce1d8] bg-white text-[#57655c] hover:border-[#aab9aa]';
                          return <button key={letter} disabled={Boolean(quizResult)} onClick={() => setQuizAnswers((current) => ({ ...current, [question.id]: letter }))} className={`flex items-start gap-2 rounded-md border px-3 py-2.5 text-left text-xs leading-5 transition ${style}`}><span className="font-bold">{letter}</span>{option}{quizResult && isCorrectOption && <Check size={14} className="ml-auto shrink-0" />}{quizResult && isChosen && !correct && <X size={14} className="ml-auto shrink-0" />}</button>;
                        })}
                      </div>
                      {quizResult && <p className="mt-2 text-xs leading-5 text-[#657269]">{quizResult.answers.find((answer) => answer.question_id === question.id)?.feedback} {question.ideal_answer}</p>}
                    </div>)}
                  </div>
                  {quizResult ? <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#e2e5de] pt-4"><div><strong className="text-sm">{quizResult.score}%</strong><p className="mt-1 text-xs text-[#6f7a72]">{quizResult.recommendation}</p></div><button onClick={() => { setQuizResult(null); setQuizAnswers({}); }} className="rounded-md border border-[#d6ddd4] px-3 py-2 text-xs font-semibold text-leaf hover:bg-white">Try again</button></div> : <button onClick={submitKnowledgeCheck} disabled={saving} className="mt-5 inline-flex h-10 items-center gap-2 rounded-md bg-ink px-4 text-xs font-semibold text-white hover:bg-[#2b3c34] disabled:opacity-50">{saving && <LoaderCircle size={14} className="animate-spin" />}Submit answers</button>}
                </section>}

                <section className="mt-9 grid gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(280px,0.8fr)]">
                  <div>
                    <div className="mb-4"><div className="text-[10px] font-bold uppercase tracking-[0.16em] text-coral">Practice to remember</div><h3 className="mt-1 font-display text-2xl">Practice set</h3></div>
                    <div className="flex flex-wrap items-end gap-2 border-y border-[#dce1d8] py-4">
                      <label className="text-[10px] font-semibold uppercase tracking-wide text-[#7a867d]">Questions<select value={practiceCount} onChange={(event) => setPracticeCount(Number(event.target.value))} className="mt-1 block h-9 rounded-md border border-[#d8ded5] bg-white px-2 text-xs font-normal text-ink">{[5, 10, 15, 20, 30].map((count) => <option key={count}>{count}</option>)}</select></label>
                      <label className="text-[10px] font-semibold uppercase tracking-wide text-[#7a867d]">Difficulty<select value={practiceDifficulty} onChange={(event) => setPracticeDifficulty(event.target.value)} className="mt-1 block h-9 rounded-md border border-[#d8ded5] bg-white px-2 text-xs font-normal text-ink">{['Matched', 'Easy', 'Medium', 'Hard', 'Mixed'].map((item) => <option key={item}>{item}</option>)}</select></label>
                      <button onClick={createPractice} disabled={saving} className="ml-auto inline-flex h-9 items-center gap-2 rounded-md border border-[#bdcbbd] px-3 text-xs font-semibold text-leaf hover:bg-white disabled:opacity-50">{saving ? <LoaderCircle size={14} className="animate-spin" /> : <Sparkles size={14} />}Generate</button>
                    </div>
                    <div className="divide-y divide-[#e2e5de]">
                      {artifacts.length === 0 ? <p className="py-4 text-xs leading-5 text-[#89948a]">Create a practice set when you are ready to check what is sticking.</p> : artifacts.map((artifact) => <div key={artifact.id} className="py-4">
                        <div className="mb-3 flex items-center justify-between gap-3"><h4 className="text-sm font-semibold">{artifact.title}</h4><span className="text-[10px] uppercase tracking-wide text-[#89948a]">{artifact.kind}</span></div>
                        {artifact.kind.startsWith('video_') ? <div className="space-y-3">{artifact.content.map((entry, index) => 'section' in entry ? <div key={`${artifact.id}-${index}`} className="rounded-md bg-[#fbfbf7] p-3"><h5 className="text-xs font-semibold text-leaf">{entry.section}</h5><p className="mt-1 whitespace-pre-wrap text-xs leading-5 text-[#657269]">{entry.text}</p></div> : null)}</div> : <div className="space-y-4">{artifact.content.map((entry, index) => {
                          if (!('question' in entry)) return null;
                          const question = entry;
                          const key = `${artifact.id}-${question.id}`;
                          const revealed = revealedPractice[key];
                          const chosen = practiceAnswers[key];
                          return <div key={key} className="rounded-md bg-[#fbfbf7] p-3">
                            <div className="mb-2 text-xs font-medium leading-5"><span className="mr-2 text-coral">{String(index + 1).padStart(2, '0')}</span>{question.question}</div>
                            {question.type === 'theory' ? <>
                              <textarea aria-label={`Your answer to practice question ${index + 1}`} value={practiceDrafts[key] ?? ''} onChange={(event) => setPracticeDrafts((current) => ({ ...current, [key]: event.target.value }))} placeholder="Write a few notes before revealing the model answer..." className="min-h-20 w-full resize-y rounded-md border border-[#e1e5dc] bg-white px-3 py-2 text-xs leading-5 text-ink" />
                              <button onClick={() => setRevealedPractice((current) => ({ ...current, [key]: !revealed }))} className="mt-2 text-[10px] font-semibold text-leaf hover:underline">{revealed ? 'Hide model answer' : 'Show model answer'}</button>
                              {revealed && <div className="mt-2 rounded bg-[#edf3ec] p-3 text-xs leading-5 text-[#53645a]"><strong>Model answer:</strong> {question.model_answer}<br /><strong>Answer guide:</strong> {question.answer_guidance}</div>}
                            </> : <>
                            <div className="grid gap-1.5">{(question.options ?? []).map((option, optionIndex) => {
                              const letter = String.fromCharCode(65 + optionIndex);
                              const style = revealed && letter === question.correct_answer ? 'border-[#86ae93] bg-[#edf6ee] text-[#315d42]' : revealed && chosen === letter ? 'border-[#dca391] bg-[#fff1ec] text-[#8d4e3b]' : chosen === letter ? 'border-leaf bg-[#edf3ec] text-leaf' : 'border-transparent text-[#66736a] hover:bg-white';
                              return <button key={letter} disabled={revealed} onClick={() => setPracticeAnswers((current) => ({ ...current, [key]: letter }))} className={`rounded border px-2.5 py-2 text-left text-[11px] leading-4 ${style}`}><strong className="mr-2">{letter}</strong>{option}</button>;
                            })}</div>
                            <button onClick={() => setRevealedPractice((current) => ({ ...current, [key]: !revealed }))} className="mt-2 text-[10px] font-semibold text-leaf hover:underline">{revealed ? 'Hide answer' : 'Check answer'}</button>
                            {revealed && <p className="mt-2 text-[11px] leading-5 text-[#657269]">{question.explanation}</p>}
                            </>}
                          </div>;
                        })}</div>}
                      </div>)}
                    </div>
                  </div>
                  <aside>
                    <div className="mb-4"><div className="text-[10px] font-bold uppercase tracking-[0.16em] text-coral">Keep exploring</div><h3 className="mt-1 font-display text-2xl">Recommended sources</h3></div>
                    <div className="divide-y divide-[#e2e5de] border-y border-[#dce1d8]">
                      {activePlan.resources.map((resource) => <a key={resource.url} href={resource.url} target="_blank" rel="noreferrer" className="group flex items-start gap-3 py-4">
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#e5ece3] text-leaf"><BookOpen size={16} /></span>
                        <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-ink group-hover:text-leaf">{resource.title}</span><span className="mt-1 block text-[10px] uppercase tracking-wide text-[#89948a]">{resource.kind}</span></span>
                        <ArrowUpRight size={15} className="mt-1 shrink-0 text-[#9ba49b] transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-leaf" />
                      </a>)}
                    </div>
                    <div className="mt-7 border-t border-[#dce1d8] pt-5">
                      <div className="mb-3 text-[10px] font-bold uppercase tracking-[0.16em] text-coral">Learn from a video</div>
                      <label className="sr-only" htmlFor="roadmap-youtube-url">YouTube URL</label>
                      <input id="roadmap-youtube-url" type="url" value={videoUrl} onChange={(event) => setVideoUrl(event.target.value)} placeholder="Paste a YouTube URL" className="h-10 w-full rounded-md border border-[#d8ded5] bg-white px-3 text-xs text-ink placeholder:text-[#9aa49a]" />
                      <div className="mt-2 flex gap-2">
                        <select aria-label="Video output format" value={youtubeMode} onChange={(event) => setYoutubeMode(event.target.value as 'notes' | 'summary')} className="h-9 min-w-0 flex-1 rounded-md border border-[#d8ded5] bg-white px-2 text-xs text-ink"><option value="notes">Detailed notes</option><option value="summary">Short summary</option></select>
                        <button onClick={processVideo} disabled={saving} className="inline-flex h-9 items-center gap-2 rounded-md bg-leaf px-3 text-xs font-semibold text-white hover:bg-[#285c4b] disabled:opacity-50">{saving ? <LoaderCircle size={13} className="animate-spin" /> : <Sparkles size={13} />}Process</button>
                      </div>
                      <p className="mt-2 text-[10px] leading-4 text-[#89948a]">Uses available captions when possible; otherwise creates a guided note-taking sheet.</p>
                    </div>
                    <div className="mt-6 border-l-2 border-coral py-1 pl-4"><div className="text-xs font-semibold">One session at a time</div><p className="mt-1 text-xs leading-5 text-[#79847b]">Pick the next small action. Your progress is saved as you go.</p></div>
                  </aside>
                </section>
                {interviewReview && <section className="mt-8 border-y border-[#dce1d8] bg-[#fbfbf7] px-4 py-5 md:px-6">
                  <div className="mb-4 flex items-start justify-between gap-3"><div><div className="text-[10px] font-bold uppercase tracking-[0.16em] text-coral">Practice explaining what you know</div><h3 className="mt-1 font-display text-xl">{interviewReview.title}</h3></div><button onClick={() => setInterviewReview(null)} className="grid h-8 w-8 place-items-center rounded-md text-[#7b877e] hover:bg-[#edf0e9]" aria-label="Close interview review"><X size={16} /></button></div>
                  <div className="divide-y divide-[#e2e5de] border-y border-[#e2e5de]">{interviewReview.questions.map((item, index) => <details key={`${item.question}-${index}`} className="py-4"><summary className="cursor-pointer text-sm font-semibold text-ink">{item.question}</summary><p className="mt-3 text-sm leading-6 text-[#657269]">{item.answer}</p>{item.follow_up && <p className="mt-2 text-xs leading-5 text-[#7c887e]"><strong>Follow-up:</strong> {item.follow_up}</p>}</details>)}</div>
                </section>}
              </>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
