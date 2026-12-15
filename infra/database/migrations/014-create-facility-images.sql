CREATE TABLE facility_images (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  facility_id BIGINT UNSIGNED NOT NULL,
  image_url VARCHAR(1000) NOT NULL,
  sort_order TINYINT UNSIGNED NOT NULL,
  is_cover BOOLEAN NOT NULL DEFAULT FALSE,
  created_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_facility_images_order (facility_id, sort_order),
  KEY idx_facility_images_cover (facility_id, is_cover),
  CONSTRAINT fk_facility_images_facility
    FOREIGN KEY (facility_id) REFERENCES facilities (id)
    ON DELETE CASCADE
) ENGINE=InnoDB
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;
