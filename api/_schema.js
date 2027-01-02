// Table/column allowlist for the local MySQL database. The query engine
// refuses anything not listed here, which keeps the generic /api/db/query
// endpoint from becoming arbitrary SQL. Keep in sync with db/schema.sql.

const t = (cols, json = []) => ({ cols, json });

export const TABLES = {
  employees: t(["id", "username", "email", "password_hash", "full_name", "position", "extension", "role", "status", "phone", "personal_email", "avatar_url", "created_at"]),
  customers: t(["id", "first_name", "last_name", "phone", "phone2", "title", "email", "project_name", "project_location", "notes", "referrer_customer_id", "referrer_name", "avatar_url", "created_by", "welcome_sms_sent_at", "created_at"]),
  customer_access: t(["customer_id", "employee_id", "created_at"]),
  tags: t(["id", "name", "color", "created_at"]),
  customer_tags: t(["customer_id", "tag_id", "created_at"]),
  tasks: t(["id", "customer_id", "project_file_id", "subject", "note", "assignee_id", "created_by", "status", "due_date", "completed_at", "reminder_after_sent_at", "reminder_before_sent_at", "created_at"]),
  visits: t(["id", "customer_id", "project_file_id", "target_type", "project_name", "project_location", "visit_at", "assignee_id", "created_by", "note", "status", "completed_at", "sms_customer_sent_at", "sms_expert_sent_at", "reminder_customer_sent_at", "reminder_expert_sent_at", "created_at"]),
  call_reports: t(["id", "customer_id", "employee_id", "subject", "report", "start_time", "end_time", "file_id", "call_id", "created_at"]),
  call_logs: t(["id", "phone", "matched_customer_id", "employee_id", "call_id", "file_id", "raw_payload", "received_at", "created_at"], ["raw_payload"]),
  customer_messages: t(["id", "customer_id", "employee_id", "reply_to_id", "message", "file_path", "file_name", "file_type", "edited_at", "created_at"]),
  customer_activities: t(["id", "customer_id", "actor_id", "action", "details", "created_at"], ["details"]),
  notifications: t(["id", "employee_id", "message", "is_read", "created_at"]),
  notification_reads: t(["notification_id", "employee_id", "read_at"]),
  sms_logs: t(["id", "kind", "customer_id", "visit_id", "recipient_type", "recipient_phone", "pattern_id", "status", "provider_id", "error", "created_at"]),
  project_files: t(["id", "name", "location", "construction_stage", "project_type", "area_sqm", "description", "created_by", "created_at"]),
  project_file_members: t(["project_file_id", "customer_id", "created_at"]),
  project_file_tags: t(["project_file_id", "tag_id", "created_at"]),
  project_messages: t(["id", "project_file_id", "employee_id", "reply_to_id", "message", "file_path", "file_name", "file_type", "edited_at", "created_at"]),
};

// Embedded many-to-one joins: `${table}->${target}` = FK column on table.
export const JOIN_FK = {
  "tasks->customers": "customer_id",
  "visits->customers": "customer_id",
  "call_reports->customers": "customer_id",
  "call_reports->employees": "employee_id",
  "customer_messages->employees": "employee_id",
  "customer_messages->customers": "customer_id",
  "project_messages->employees": "employee_id",
  "notifications->employees": "employee_id",
  "customers->employees": "created_by",
  "project_files->employees": "created_by",
};

// Aliased embeds creator:created_by(...) — FK column -> target table.
export const FK_TABLE = {
  created_by: "employees",
  assignee_id: "employees",
  actor_id: "employees",
  employee_id: "employees",
  customer_id: "customers",
  matched_customer_id: "customers",
  referrer_customer_id: "customers",
  project_file_id: "project_files",
  reply_to_id: "customer_messages",
};

// One-to-many child embeds: `${parent}->${child}` = FK column on child.
export const CHILD_FK = {
  "project_files->project_file_members": "project_file_id",
  "project_files->project_file_tags": "project_file_id",
  "customers->customer_tags": "customer_id",
  "customers->customer_access": "customer_id",
};
