export type UserRole = 'teacher' | 'student'
export type Language = 'en' | 'bn'

export type ExamType = 'mcq_pdf' | 'mcq_typed' | 'written'
export type ExamStatus = 'draft' | 'published' | 'closed' | 'archived'
export type ResultPolicy = 'instant' | 'after_close' | 'manual'
export type AttemptStatus = 'in_progress' | 'submitted' | 'auto_submitted' | 'void'

export interface Profile {
  id: string
  role: UserRole
  full_name: string
  student_code: string | null
  batch_id: string | null
  phone: string | null
  language: Language
  active: boolean
  created_at: string
}

export interface Batch {
  id: string
  name: string
  subject: string | null
  description: string | null
  created_at: string
}

export interface Exam {
  id: string
  type: ExamType
  title: string
  subject: string | null
  batch_id: string | null
  duration_min: number
  total_marks: number
  starts_at: string | null
  ends_at: string | null
  status: ExamStatus
  result_policy: ResultPolicy
  shuffle_questions: boolean
  shuffle_options: boolean
  negative_marking: boolean
  instructions: string | null
  results_released_at: string | null
  created_by: string | null
  created_at: string
  updated_at?: string
}

export interface QuestionOption {
  key: string
  text: string | null
  image_path: string | null
}

export type QuestionType = 'mcq' | 'numeric' | 'true_false' | 'written'

export interface ExamQuestion {
  id: string
  exam_id: string
  bank_id: string | null
  position: number
  type: QuestionType
  marks: number
  negative_marks: number
  stem_text: string | null
  stem_image_path: string | null
  options: QuestionOption[]
  correct_option: string | null
  numeric_answer: number | null
  numeric_tolerance: number
  explanation: string | null
  pdf_page: number | null
  pdf_crop: unknown
  created_at?: string
}

export interface QuestionBankItem {
  id: string
  type: QuestionType
  topic: string | null
  stem_text: string | null
  stem_image_path: string | null
  options: QuestionOption[]
  correct_option: string | null
  numeric_answer: number | null
  numeric_tolerance: number
  explanation: string | null
  marks: number
  tags: string[]
  difficulty: number
  created_by: string | null
  created_at: string
  updated_at?: string
}

export interface Attempt {
  id: string
  exam_id: string
  student_id: string
  started_at: string
  server_deadline: string | null
  submitted_at: string | null
  status: AttemptStatus
  score: number | null
  total_marks: number | null
  violation_count: number
  device_token: string | null
  flagged: boolean
  teacher_remark: string | null
  created_at?: string
  updated_at?: string
}

/** Shape returned by the dashboard queries, joined with exam metadata. */
export interface AttemptWithExam extends Attempt {
  exam:
    | (Pick<Exam, 'id' | 'title' | 'subject' | 'type' | 'total_marks'> &
        Pick<Exam, 'status' | 'result_policy' | 'results_released_at'>)
    | null
}

export interface ExamWithAttempt extends Exam {
  attempt: Pick<Attempt, 'id' | 'status' | 'score' | 'submitted_at'> | null
}

export interface StudentSummary {
  full_name: string
  student_code: string | null
}

/** Teacher result list row. */
export interface AttemptWithStudent extends Attempt {
  student: StudentSummary | null
}

/** Sanitised question delivered to the runner — never carries the answer key. */
export interface PaperQuestion {
  id: string
  position: number
  marks: number
  type?: QuestionType
  stem_text: string | null
  stem_image_path: string | null
  options: QuestionOption[]
}

export interface PaperExam {
  id: string
  title: string
  subject: string | null
  type?: ExamType
  instructions: string | null
  duration_min: number
  total_marks: number
  shuffle_questions: boolean
  shuffle_options: boolean
}

export interface SavedAnswer {
  selected_option?: string | null
  text_answer?: string | null
  photo_path?: string | null
}

export interface StartAttemptInProgress {
  state: 'in_progress'
  attempt_id: string
  server_now: string
  remaining_seconds: number
  attempt: {
    id: string
    started_at: string
    server_deadline: string
  }
  exam: PaperExam
  questions: PaperQuestion[]
  answers: Record<string, string | SavedAnswer>
}

export interface StartAttemptFinished {
  state: 'finished'
  attempt_id: string
  status: AttemptStatus
  submitted_at: string | null
  score: number | null
  total_marks: number | null
  results_visible: boolean
}

export type StartAttemptResponse = StartAttemptInProgress | StartAttemptFinished

export interface ReviewQuestion extends PaperQuestion {
  correct_option: string | null
  explanation: string | null
  selected_option: string | null
  text_answer?: string | null
  photo_path?: string | null
  teacher_note?: string | null
  is_correct: boolean | null
  awarded_marks: number
}

export interface AttemptResultVisible {
  visible: true
  shared?: boolean
  attempt_id: string
  exam_id: string
  exam_title: string
  exam_subject: string | null
  status: AttemptStatus
  submitted_at: string | null
  started_at: string
  score: number
  total_marks: number
  answered: number
  correct: number
  question_count: number
  result_policy: ResultPolicy
  student_name?: string | null
  questions: ReviewQuestion[]
}

export interface AttemptResultHidden {
  visible: false
  attempt_id: string
  exam_id: string
  exam_title: string
  status: AttemptStatus
  submitted_at: string | null
  result_policy: ResultPolicy
}

export type AttemptResult = AttemptResultVisible | AttemptResultHidden

export interface SaveAnswerResponse {
  ok: boolean
  code?: 'EXPIRED' | 'ATTEMPT_CLOSED'
  status?: AttemptStatus
  server_now?: string
  remaining_seconds?: number
}

export interface SubmitAttemptResponse {
  ok: boolean
  status: AttemptStatus
  submitted_at: string | null
  score: number | null
  total_marks: number | null
  results_visible: boolean
}
