CREATE TABLE price_history (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  facility_id BIGINT UNSIGNED NOT NULL,
  court_id BIGINT UNSIGNED NOT NULL,
  facility_name VARCHAR(160) NOT NULL,
  court_name VARCHAR(120) NOT NULL,
  price_type ENUM('NORMAL', 'PEAK') NOT NULL,
  old_price DECIMAL(12,0) NOT NULL,
  new_price DECIMAL(12,0) NOT NULL,
  changed_at DATETIME(3) NOT NULL,
  applies_from DATE NOT NULL,
  applies_until DATE NULL,
  changed_by BIGINT UNSIGNED NULL,
  changed_by_name VARCHAR(160) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_price_history_changed (changed_at, id),
  KEY idx_price_history_facility_changed (facility_id, changed_at, id),
  KEY idx_price_history_court_changed (court_id, changed_at, id)
) ENGINE=InnoDB
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;
