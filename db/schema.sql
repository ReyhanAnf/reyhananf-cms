-- reyhananf-cms MySQL Schema (v1.0)
-- Compatible with MySQL 8+ and MariaDB (cPanel)

CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(190) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  name VARCHAR(120) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS projects (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  slug VARCHAR(160) NOT NULL UNIQUE,
  kind ENUM('work', 'playground') NOT NULL DEFAULT 'work',
  title VARCHAR(180) NOT NULL,
  summary TEXT NOT NULL,
  cover_image VARCHAR(255) NULL,
  gallery JSON NULL,
  live_url VARCHAR(500) NULL,
  repo_url VARCHAR(500) NULL,
  category VARCHAR(80) NOT NULL DEFAULT 'fullstack',
  tech_tags JSON NOT NULL,
  is_featured TINYINT(1) NOT NULL DEFAULT 0,
  sort_order INT NOT NULL DEFAULT 100,
  status ENUM('draft', 'published') NOT NULL DEFAULT 'draft',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_projects_kind_status_order (kind, status, sort_order, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS articles (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  slug VARCHAR(180) NOT NULL UNIQUE,
  title VARCHAR(220) NOT NULL,
  excerpt TEXT NOT NULL,
  cover_image VARCHAR(255) NULL,
  content_html LONGTEXT NOT NULL,
  tags JSON NOT NULL,
  status ENUM('draft', 'published') NOT NULL DEFAULT 'draft',
  published_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_articles_status_published (status, published_at, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS design_refs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(200) NOT NULL,
  source_url VARCHAR(500) NOT NULL,
  screenshot_image VARCHAR(255) NULL,
  attachments JSON NULL,
  tags JSON NOT NULL,
  notes TEXT NOT NULL,
  sort_order INT NOT NULL DEFAULT 100,
  status ENUM('draft', 'published') NOT NULL DEFAULT 'draft',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_design_refs_status_order (status, sort_order, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS skill_platforms (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  slug VARCHAR(80) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  install_hint VARCHAR(255) NOT NULL DEFAULT '',
  sort_order INT NOT NULL DEFAULT 100
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS skills (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  slug VARCHAR(160) NOT NULL UNIQUE,
  name VARCHAR(180) NOT NULL,
  version VARCHAR(40) NOT NULL DEFAULT '1.0.0',
  category VARCHAR(80) NOT NULL DEFAULT 'workflow',
  summary TEXT NOT NULL,
  skill_md LONGTEXT NOT NULL,
  package_file VARCHAR(255) NULL,
  checksum_sha256 CHAR(64) NULL,
  repo_url VARCHAR(500) NULL,
  install_cmd VARCHAR(600) NULL,
  download_count INT UNSIGNED NOT NULL DEFAULT 0,
  status ENUM('draft', 'published') NOT NULL DEFAULT 'draft',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_skills_status_name (status, name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS skill_platform_map (
  skill_id BIGINT UNSIGNED NOT NULL,
  platform_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (skill_id, platform_id),
  CONSTRAINT fk_spm_skill FOREIGN KEY (skill_id) REFERENCES skills(id) ON DELETE CASCADE,
  CONSTRAINT fk_spm_platform FOREIGN KEY (platform_id) REFERENCES skill_platforms(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS publish_logs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  triggered_by BIGINT UNSIGNED NULL,
  status ENUM('triggered', 'failed') NOT NULL,
  http_status INT NULL,
  message TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_publish_user FOREIGN KEY (triggered_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS short_links (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(80) NOT NULL UNIQUE,
  title VARCHAR(180) NOT NULL DEFAULT '',
  target_url VARCHAR(2000) NOT NULL,
  clicks INT UNSIGNED NOT NULL DEFAULT 0,
  status ENUM('active', 'paused') NOT NULL DEFAULT 'active',
  expires_at DATETIME NULL,
  notes VARCHAR(500) NOT NULL DEFAULT '',
  last_clicked_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_short_links_status_code (status, code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS short_link_clicks (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  short_link_id BIGINT UNSIGNED NOT NULL,
  referrer_host VARCHAR(190) NOT NULL DEFAULT 'direct',
  device_type ENUM('desktop', 'mobile', 'cli', 'bot') NOT NULL DEFAULT 'desktop',
  clicked_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_slc_clicked_at (clicked_at),
  INDEX idx_slc_link_id (short_link_id),
  CONSTRAINT fk_slc_link FOREIGN KEY (short_link_id) REFERENCES short_links(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS skill_download_logs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  skill_id BIGINT UNSIGNED NOT NULL,
  referrer_host VARCHAR(190) NOT NULL DEFAULT 'direct',
  device_type ENUM('desktop', 'mobile', 'cli', 'bot') NOT NULL DEFAULT 'cli',
  downloaded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_sdl_downloaded_at (downloaded_at),
  INDEX idx_sdl_skill_id (skill_id),
  CONSTRAINT fk_sdl_skill FOREIGN KEY (skill_id) REFERENCES skills(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS site_profile (
  id TINYINT UNSIGNED PRIMARY KEY,
  full_name VARCHAR(160) NOT NULL,
  role_title VARCHAR(160) NOT NULL,
  headline VARCHAR(220) NOT NULL,
  headline_muted VARCHAR(220) NOT NULL DEFAULT '',
  bio TEXT NOT NULL,
  location VARCHAR(120) NOT NULL DEFAULT 'Indonesia',
  availability VARCHAR(160) NOT NULL DEFAULT 'Open to collaborating',
  email VARCHAR(190) NOT NULL DEFAULT '',
  github_url VARCHAR(500) NOT NULL DEFAULT '',
  linkedin_url VARCHAR(500) NOT NULL DEFAULT '',
  resume_url VARCHAR(500) NOT NULL DEFAULT '',
  working_with JSON NOT NULL,
  experiences JSON NOT NULL,
  tech_stack JSON NULL,
  achievements JSON NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS vault_items (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  kind ENUM('prompt', 'snippet') NOT NULL DEFAULT 'prompt',
  title VARCHAR(200) NOT NULL,
  category VARCHAR(80) NOT NULL DEFAULT 'general',
  language VARCHAR(40) NOT NULL DEFAULT 'text',
  content LONGTEXT NOT NULL,
  tags JSON NOT NULL,
  notes VARCHAR(500) NOT NULL DEFAULT '',
  is_pinned TINYINT(1) NOT NULL DEFAULT 0,
  copy_count INT UNSIGNED NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_vault_kind_pin (kind, is_pinned, updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ideas (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(220) NOT NULL,
  kind ENUM('video', 'article', 'project', 'skill') NOT NULL DEFAULT 'video',
  stage ENUM('idea', 'scripting', 'ready', 'published') NOT NULL DEFAULT 'idea',
  priority ENUM('low', 'medium', 'high') NOT NULL DEFAULT 'medium',
  hook VARCHAR(400) NOT NULL DEFAULT '',
  reference_url VARCHAR(500) NOT NULL DEFAULT '',
  notes TEXT NOT NULL,
  tags JSON NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_ideas_stage_priority (stage, priority, updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS spec_projects (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  slug VARCHAR(120) NOT NULL UNIQUE,
  name VARCHAR(180) NOT NULL,
  repo_name VARCHAR(160) NOT NULL DEFAULT '',
  stack_preset VARCHAR(80) NOT NULL DEFAULT 'laravel-livewire',
  description TEXT NOT NULL,
  rules_md LONGTEXT NOT NULL,
  architecture_md LONGTEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_spec_projects_updated (updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS spec_workspaces (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  project_id BIGINT UNSIGNED NULL,
  slug VARCHAR(120) NOT NULL UNIQUE,
  title VARCHAR(200) NOT NULL,
  repo_name VARCHAR(160) NOT NULL DEFAULT '',
  stack_preset VARCHAR(80) NOT NULL DEFAULT 'laravel-livewire',
  mode ENUM('lite', 'full') NOT NULL DEFAULT 'full',
  stage ENUM('discovery', 'spec', 'approved', 'in_progress', 'audit', 'done') NOT NULL DEFAULT 'discovery',
  summary TEXT NOT NULL,
  prd_md LONGTEXT NOT NULL,
  spec_md LONGTEXT NOT NULL,
  flow_md LONGTEXT NOT NULL,
  tasks_json JSON NOT NULL,
  changes_json JSON NOT NULL,
  tags JSON NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_spec_workspaces_stage_updated (stage, updated_at),
  INDEX idx_spec_workspaces_project (project_id),
  CONSTRAINT fk_sw_project FOREIGN KEY (project_id) REFERENCES spec_projects(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mcp_connections (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  client_id VARCHAR(120) NOT NULL UNIQUE,
  client_name VARCHAR(120) NOT NULL DEFAULT 'spec-mcp',
  hostname VARCHAR(120) NOT NULL DEFAULT '',
  workspace_path VARCHAR(255) NOT NULL DEFAULT '',
  last_action VARCHAR(120) NOT NULL DEFAULT 'connected',
  ip_address VARCHAR(64) NOT NULL DEFAULT '',
  last_seen_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_mcp_conn_last_seen (last_seen_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
