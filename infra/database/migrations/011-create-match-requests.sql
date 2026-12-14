CREATE TABLE match_requests (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  booking_id BIGINT UNSIGNED NOT NULL,
  owner_user_id BIGINT UNSIGNED NOT NULL,
  status ENUM('SEARCHING','WAITING_RELAX','MATCHED','CANCELLED','EXPIRED') NOT NULL,
  search_mode ENUM('RANDOM','CRITERIA') NOT NULL,
  gender_criterion ENUM('ANY','MALE','FEMALE') NULL,
  skill_criterion ENUM('BEGINNER','INTERMEDIATE','GOOD') NULL,
  format ENUM('SINGLES','DOUBLES') NULL,
  message VARCHAR(1000) NULL,
  participant_kind ENUM('INDIVIDUAL','TEAM_REP') NULL,
  matched_user_id BIGINT UNSIGNED NULL,
  match_code VARCHAR(40) NULL,
  contribution_amount DECIMAL(12,0) NULL,
  relaxed BOOLEAN NOT NULL DEFAULT FALSE,
  relaxation_count TINYINT UNSIGNED NOT NULL DEFAULT 0,
  cycle_no TINYINT UNSIGNED NOT NULL DEFAULT 1,
  cycle_started_at DATETIME(3) NOT NULL,
  cycle_expires_at DATETIME(3) NOT NULL,
  cycle_ends_at DATETIME(3) NULL,
  relax_decision_expires_at DATETIME(3) NULL,
  decision_ends_at DATETIME(3) NULL,
  matched_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_match_requests_booking (booking_id),
  UNIQUE KEY uq_match_requests_match_code (match_code),
  KEY idx_match_requests_status_cycle (status, cycle_expires_at),
  KEY idx_match_requests_status_relax (status, relax_decision_expires_at),
  KEY idx_match_requests_owner_status (owner_user_id, status),
  CONSTRAINT chk_match_requests_relaxation_count CHECK (relaxation_count <= 1),
  CONSTRAINT chk_match_requests_cycle_no CHECK (cycle_no IN (1, 2)),
  CONSTRAINT fk_match_requests_booking
    FOREIGN KEY (booking_id) REFERENCES bookings (id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_match_requests_owner
    FOREIGN KEY (owner_user_id) REFERENCES users (id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_match_requests_matched_user
    FOREIGN KEY (matched_user_id) REFERENCES users (id)
    ON DELETE RESTRICT
) ENGINE=InnoDB
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

CREATE TABLE match_request_events (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  booking_id BIGINT UNSIGNED NOT NULL,
  match_request_id BIGINT UNSIGNED NULL,
  actor_user_id BIGINT UNSIGNED NULL,
  event_type VARCHAR(40) NOT NULL,
  event_key VARCHAR(120) NOT NULL,
  from_status ENUM('SEARCHING','WAITING_RELAX','MATCHED','CANCELLED','EXPIRED') NULL,
  to_status ENUM('SEARCHING','WAITING_RELAX','MATCHED','CANCELLED','EXPIRED') NULL,
  error_code VARCHAR(80) NULL,
  request_id CHAR(36) NULL,
  created_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_match_request_events_event_key (event_key),
  KEY idx_match_request_events_request_created (match_request_id, created_at, id),
  KEY idx_match_request_events_booking_created (booking_id, created_at),
  KEY idx_match_request_events_type_created (event_type, created_at),
  KEY idx_match_request_events_error_created (error_code, created_at),
  CONSTRAINT fk_match_request_events_booking
    FOREIGN KEY (booking_id) REFERENCES bookings (id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_match_request_events_request
    FOREIGN KEY (match_request_id) REFERENCES match_requests (id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_match_request_events_actor
    FOREIGN KEY (actor_user_id) REFERENCES users (id)
    ON DELETE SET NULL
) ENGINE=InnoDB
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;
