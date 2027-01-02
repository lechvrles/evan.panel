-- evan.panel local database schema (cPanel MySQL / MariaDB)
-- Import into the empty database you created in cPanel (phpMyAdmin > Import,
-- or: mysql -u DB_USER -p DB_NAME < db/schema.sql).
-- IDs stay UUID strings so exported Supabase rows import unchanged.

SET NAMES utf8mb4;
SET time_zone = '+00:00';

CREATE TABLE IF NOT EXISTS employees (
  id CHAR(36) NOT NULL DEFAULT (UUID()),
  username VARCHAR(100) NULL,
  email VARCHAR(255) NULL,
  password_hash VARCHAR(255) NULL,
  full_name VARCHAR(255) NOT NULL DEFAULT '',
  position VARCHAR(255) NOT NULL DEFAULT '',
  extension VARCHAR(50) NOT NULL DEFAULT '',
  role VARCHAR(50) NOT NULL DEFAULT 'employee',
  status VARCHAR(50) NOT NULL DEFAULT 'active',
  phone VARCHAR(50) NULL,
  personal_email VARCHAR(255) NULL,
  avatar_url TEXT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_employees_username (username),
  UNIQUE KEY uq_employees_email (email),
  KEY idx_employees_extension (extension)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS customers (
  id CHAR(36) NOT NULL DEFAULT (UUID()),
  first_name VARCHAR(255) NOT NULL DEFAULT '',
  last_name VARCHAR(255) NOT NULL DEFAULT '',
  phone VARCHAR(50) NOT NULL DEFAULT '',
  phone2 VARCHAR(50) NULL,
  title VARCHAR(255) NOT NULL DEFAULT '',
  email VARCHAR(255) NOT NULL DEFAULT '',
  project_name VARCHAR(500) NOT NULL DEFAULT '',
  project_location VARCHAR(500) NOT NULL DEFAULT '',
  notes TEXT NULL,
  referrer_customer_id CHAR(36) NULL,
  referrer_name VARCHAR(255) NULL,
  avatar_url TEXT NULL,
  created_by CHAR(36) NULL,
  welcome_sms_sent_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_customers_phone (phone),
  KEY idx_customers_created_by (created_by),
  CONSTRAINT fk_customers_referrer FOREIGN KEY (referrer_customer_id) REFERENCES customers (id) ON DELETE SET NULL,
  CONSTRAINT fk_customers_created_by FOREIGN KEY (created_by) REFERENCES employees (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS customer_access (
  customer_id CHAR(36) NOT NULL,
  employee_id CHAR(36) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (customer_id, employee_id),
  CONSTRAINT fk_access_customer FOREIGN KEY (customer_id) REFERENCES customers (id) ON DELETE CASCADE,
  CONSTRAINT fk_access_employee FOREIGN KEY (employee_id) REFERENCES employees (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tags (
  id CHAR(36) NOT NULL DEFAULT (UUID()),
  name VARCHAR(255) NOT NULL,
  color VARCHAR(20) NOT NULL DEFAULT '#FFCF68',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_tags_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS customer_tags (
  customer_id CHAR(36) NOT NULL,
  tag_id CHAR(36) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (customer_id, tag_id),
  CONSTRAINT fk_ct_customer FOREIGN KEY (customer_id) REFERENCES customers (id) ON DELETE CASCADE,
  CONSTRAINT fk_ct_tag FOREIGN KEY (tag_id) REFERENCES tags (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS project_files (
  id CHAR(36) NOT NULL DEFAULT (UUID()),
  name VARCHAR(500) NOT NULL DEFAULT '',
  location VARCHAR(500) NOT NULL DEFAULT '',
  construction_stage VARCHAR(255) NULL,
  project_type VARCHAR(255) NULL,
  area_sqm DECIMAL(14,2) NULL,
  description TEXT NULL,
  created_by CHAR(36) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  CONSTRAINT fk_pf_created_by FOREIGN KEY (created_by) REFERENCES employees (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS project_file_members (
  project_file_id CHAR(36) NOT NULL,
  customer_id CHAR(36) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (project_file_id, customer_id),
  CONSTRAINT fk_pfm_project FOREIGN KEY (project_file_id) REFERENCES project_files (id) ON DELETE CASCADE,
  CONSTRAINT fk_pfm_customer FOREIGN KEY (customer_id) REFERENCES customers (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS project_file_tags (
  project_file_id CHAR(36) NOT NULL,
  tag_id CHAR(36) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (project_file_id, tag_id),
  CONSTRAINT fk_pft_project FOREIGN KEY (project_file_id) REFERENCES project_files (id) ON DELETE CASCADE,
  CONSTRAINT fk_pft_tag FOREIGN KEY (tag_id) REFERENCES tags (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tasks (
  id CHAR(36) NOT NULL DEFAULT (UUID()),
  customer_id CHAR(36) NULL,
  project_file_id CHAR(36) NULL,
  subject VARCHAR(1000) NOT NULL DEFAULT '',
  note TEXT NULL,
  assignee_id CHAR(36) NULL,
  created_by CHAR(36) NULL,
  status VARCHAR(50) NULL DEFAULT 'open',
  due_date DATETIME(3) NULL,
  completed_at DATETIME(3) NULL,
  reminder_after_sent_at DATETIME(3) NULL,
  reminder_before_sent_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_tasks_customer (customer_id),
  KEY idx_tasks_assignee (assignee_id),
  KEY idx_tasks_project (project_file_id),
  CONSTRAINT fk_tasks_customer FOREIGN KEY (customer_id) REFERENCES customers (id) ON DELETE CASCADE,
  CONSTRAINT fk_tasks_project FOREIGN KEY (project_file_id) REFERENCES project_files (id) ON DELETE SET NULL,
  CONSTRAINT fk_tasks_assignee FOREIGN KEY (assignee_id) REFERENCES employees (id) ON DELETE SET NULL,
  CONSTRAINT fk_tasks_created_by FOREIGN KEY (created_by) REFERENCES employees (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS visits (
  id CHAR(36) NOT NULL DEFAULT (UUID()),
  customer_id CHAR(36) NULL,
  project_file_id CHAR(36) NULL,
  target_type VARCHAR(50) NULL,
  project_name VARCHAR(500) NULL,
  project_location VARCHAR(500) NULL,
  visit_at DATETIME(3) NULL,
  assignee_id CHAR(36) NULL,
  created_by CHAR(36) NULL,
  note TEXT NULL,
  status VARCHAR(50) NULL DEFAULT 'open',
  completed_at DATETIME(3) NULL,
  sms_customer_sent_at DATETIME(3) NULL,
  sms_expert_sent_at DATETIME(3) NULL,
  reminder_customer_sent_at DATETIME(3) NULL,
  reminder_expert_sent_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_visits_customer (customer_id),
  KEY idx_visits_assignee (assignee_id),
  KEY idx_visits_at (visit_at),
  CONSTRAINT fk_visits_customer FOREIGN KEY (customer_id) REFERENCES customers (id) ON DELETE CASCADE,
  CONSTRAINT fk_visits_project FOREIGN KEY (project_file_id) REFERENCES project_files (id) ON DELETE SET NULL,
  CONSTRAINT fk_visits_assignee FOREIGN KEY (assignee_id) REFERENCES employees (id) ON DELETE SET NULL,
  CONSTRAINT fk_visits_created_by FOREIGN KEY (created_by) REFERENCES employees (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS call_reports (
  id CHAR(36) NOT NULL DEFAULT (UUID()),
  customer_id CHAR(36) NULL,
  employee_id CHAR(36) NULL,
  subject VARCHAR(1000) NOT NULL DEFAULT '',
  report TEXT NULL,
  start_time BIGINT NULL,
  end_time BIGINT NULL,
  file_id VARCHAR(255) NULL,
  call_id VARCHAR(255) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_reports_customer (customer_id),
  KEY idx_reports_call (call_id),
  CONSTRAINT fk_reports_customer FOREIGN KEY (customer_id) REFERENCES customers (id) ON DELETE CASCADE,
  CONSTRAINT fk_reports_employee FOREIGN KEY (employee_id) REFERENCES employees (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS call_logs (
  id CHAR(36) NOT NULL DEFAULT (UUID()),
  phone VARCHAR(50) NULL,
  matched_customer_id CHAR(36) NULL,
  employee_id CHAR(36) NULL,
  call_id VARCHAR(255) NULL,
  file_id VARCHAR(255) NULL,
  raw_payload JSON NULL,
  received_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_call_logs_call_id (call_id),
  KEY idx_call_logs_received (received_at),
  KEY idx_call_logs_phone (phone),
  CONSTRAINT fk_call_logs_customer FOREIGN KEY (matched_customer_id) REFERENCES customers (id) ON DELETE SET NULL,
  CONSTRAINT fk_call_logs_employee FOREIGN KEY (employee_id) REFERENCES employees (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS customer_messages (
  id CHAR(36) NOT NULL DEFAULT (UUID()),
  customer_id CHAR(36) NULL,
  employee_id CHAR(36) NULL,
  reply_to_id CHAR(36) NULL,
  message TEXT NULL,
  file_path VARCHAR(1000) NULL,
  file_name VARCHAR(500) NULL,
  file_type VARCHAR(255) NULL,
  edited_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_cm_customer (customer_id),
  CONSTRAINT fk_cm_customer FOREIGN KEY (customer_id) REFERENCES customers (id) ON DELETE CASCADE,
  CONSTRAINT fk_cm_employee FOREIGN KEY (employee_id) REFERENCES employees (id) ON DELETE SET NULL,
  CONSTRAINT fk_cm_reply FOREIGN KEY (reply_to_id) REFERENCES customer_messages (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS project_messages (
  id CHAR(36) NOT NULL DEFAULT (UUID()),
  project_file_id CHAR(36) NULL,
  employee_id CHAR(36) NULL,
  reply_to_id CHAR(36) NULL,
  message TEXT NULL,
  file_path VARCHAR(1000) NULL,
  file_name VARCHAR(500) NULL,
  file_type VARCHAR(255) NULL,
  edited_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_pm_project (project_file_id),
  CONSTRAINT fk_pm_project FOREIGN KEY (project_file_id) REFERENCES project_files (id) ON DELETE CASCADE,
  CONSTRAINT fk_pm_employee FOREIGN KEY (employee_id) REFERENCES employees (id) ON DELETE SET NULL,
  CONSTRAINT fk_pm_reply FOREIGN KEY (reply_to_id) REFERENCES project_messages (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS customer_activities (
  id CHAR(36) NOT NULL DEFAULT (UUID()),
  customer_id CHAR(36) NULL,
  actor_id CHAR(36) NULL,
  action VARCHAR(100) NOT NULL DEFAULT '',
  details JSON NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_activities_customer (customer_id),
  CONSTRAINT fk_activities_customer FOREIGN KEY (customer_id) REFERENCES customers (id) ON DELETE CASCADE,
  CONSTRAINT fk_activities_actor FOREIGN KEY (actor_id) REFERENCES employees (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notifications (
  id CHAR(36) NOT NULL DEFAULT (UUID()),
  employee_id CHAR(36) NULL,
  message TEXT NOT NULL,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_notifications_employee (employee_id),
  CONSTRAINT fk_notifications_employee FOREIGN KEY (employee_id) REFERENCES employees (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notification_reads (
  notification_id CHAR(36) NOT NULL,
  employee_id CHAR(36) NOT NULL,
  read_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (notification_id, employee_id),
  CONSTRAINT fk_nr_notification FOREIGN KEY (notification_id) REFERENCES notifications (id) ON DELETE CASCADE,
  CONSTRAINT fk_nr_employee FOREIGN KEY (employee_id) REFERENCES employees (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sms_logs (
  id CHAR(36) NOT NULL DEFAULT (UUID()),
  kind VARCHAR(100) NULL,
  customer_id CHAR(36) NULL,
  visit_id CHAR(36) NULL,
  recipient_type VARCHAR(50) NULL,
  recipient_phone VARCHAR(50) NULL,
  pattern_id VARCHAR(100) NULL,
  status VARCHAR(50) NULL,
  provider_id VARCHAR(255) NULL,
  error TEXT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  CONSTRAINT fk_sms_customer FOREIGN KEY (customer_id) REFERENCES customers (id) ON DELETE SET NULL,
  CONSTRAINT fk_sms_visit FOREIGN KEY (visit_id) REFERENCES visits (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
