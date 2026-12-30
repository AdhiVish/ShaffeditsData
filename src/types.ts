export type Status = 'pending' | 'approved' | 'rejected'

export interface Profile {
  id: string
  email: string
  full_name: string
  role_title: string
  phone: string | null
  services: string[] | null
  status: Status
  is_owner: boolean
  viewer: string
  created_at: string
}

export interface DirectoryEntry {
  id: string
  full_name: string
  role_title: string
}

export interface Invite {
  email: string
  full_name: string
  role_title: string
  phone: string | null
  services: string[] | null
  created_at: string
}

/** A task as the database stores it. */
export interface TaskRow {
  /** Set by supabase/31_one_status.sql: 'Not delivered' or 'Delivered to client'. Empty on a finished task = delivered. */
  delivery?: string | null
  id: number
  title: string | null
  client: string | null
  service: string
  owner_id: string | null
  assignee_role: string | null
  created_by: string | null
  status: string
  cadence: string
  due: string
  done_on: string | null
  notes: string | null
  created_at: string
  /** hh:mm:ss, or null (09_calendar.sql) */
  due_time?: string | null
  reminder_minutes?: number
  /** Service stage, e.g. Editing (25_workflow.sql) */
  stage?: string | null
  /** The copy a "Write copy" task is for (25_workflow.sql) */
  content_id?: number | null
  /** Others on the task, after owner_id and assignee_role (28a_shared_tasks.sql) */
  co_owner_ids?: string[]
  co_roles?: string[]
  /** Colour label (26_task_board.sql) */
  label?: string
  /** Reel, Carousel, Static or Story; '' = not a post, null = nobody has said (36_share_to_calendar.sql) */
  format?: string | null
  /** When it went onto the client's calendar, or null (36_share_to_calendar.sql) */
  shared_at?: string | null
  /** When it was completed, or null; deleted 48 hours later (43_clear_completed.sql) */
  completed_at?: string | null
}

export interface CommentRow {
  id: number
  task_id: number
  parent_id: number | null
  author_id: string
  author_name: string | null
  body: string
  created_at: string
}

export interface Comment {
  id: number
  author: string
  author_id: string
  text: string
  ts: number
  parent: number | null
}

/** A task in the app: dates are days from today (0 = today, -2 = two days ago). */
export interface Task {
  id: number
  title: string
  client: string
  service: string
  /** Everyone it is assigned to (empty = nobody), and their names in the same order. */
  owner_ids: string[]
  owners: string[]
  /** Roles it is for. A role with nobody picked from it is open to everyone in it. */
  roles: string[]
  created_by: string | null
  status: string
  /** Finished and shared with the client (only the owner says so). False for a task that is only Completed. */
  delivered?: boolean
  /** Shared through the client's calendar, which completes it: shown as Completed. */
  shared?: boolean
  /** Reel, Carousel, Static or Story; '' = not a post, null = nobody has said (see contentCode.formatOf). */
  format?: string | null
  notes: string
  comments: Comment[]
  due: number
  done: number | null
  /** Day offset of when the task was added (from created_at). */
  created: number
  cadence: string
  /** hh:mm or '' */
  time: string
  reminder: number
  /** Service stage ('' = worked out from the status, see lib.stageOf). */
  stage: string
  /** The copy this task is for, or null. */
  contentId: number | null
  /** Colour label (lib.LABELS name) or ''. */
  label: string
  /** When it was added (timestamp). */
  createdAt?: string
  /** When it was completed (timestamp), or ''. */
  completedAt?: string
}

export type ContentKind = 'ideation' | 'copy'

export interface ContentEntry {
  id: number
  kind: ContentKind
  title: string
  client: string
  format: string
  platform: string
  author: string
  date: string
  status: string
  body: string
  links: string[]
  ideaId: number | null
  /** Colour label (lib.LABELS name) or '' (21_content_label.sql). */
  label: string
  /** Week 1-4 on the client's calendar (39_content_to_calendar.sql). An idea: the week chosen for later. A copy: where its post is. */
  week?: number | null
  /** First day of the month its post is in; only on a copy that is on the calendar. */
  calMonth?: string
  /** yyyy-mm-dd it was added ('' if not known). */
  created?: string
  /** When it was added (timestamp). */
  createdAt?: string
}
