-- phpMyAdmin SQL Dump
-- Sample in the shape of the old PHP system's database, for tests.

SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";
/*!40101 SET NAMES utf8mb4 */;

CREATE TABLE `companies` (
  `id` int(11) NOT NULL,
  `name` varchar(255) NOT NULL,
  `address` text DEFAULT NULL,
  `phone` varchar(50) DEFAULT NULL,
  `email` varchar(255) DEFAULT NULL,
  `logo` varchar(255) DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT INTO `companies` (`id`, `name`, `address`, `phone`, `email`, `logo`, `created_at`) VALUES
(1, 'Galana Electricals', 'Utawala, Nairobi', '0710000000', 'info@galana.example', 'uploads/galanalogo.png', '2025-05-27 10:00:00'),
(2, 'Eco-Flow Ltd', NULL, NULL, NULL, NULL, '2025-06-01 08:30:00');

CREATE TABLE `roles` (`id` int(11) NOT NULL, `name` varchar(50) NOT NULL) ENGINE=InnoDB;
INSERT INTO `roles` VALUES (1,'admin'),(2,'manager'),(3,'user');

-- mysqldump style: no column list, the CREATE TABLE gives the order
CREATE TABLE `users` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `username` varchar(50) NOT NULL,
  `email` varchar(255) DEFAULT NULL,
  `password` varchar(255) NOT NULL,
  `company_id` int(11) DEFAULT NULL,
  `status` enum('active','inactive') DEFAULT 'active',
  `created_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `company_id` (`company_id`)
) ENGINE=InnoDB;
INSERT INTO `users` VALUES (1,'superadmin','admin@example.com','$2y$10$abcdefghijklmnopqrstuuMXl0r3cWQ8bGzJ6m2Zq1W5n9d7yQe1K',NULL,'active','2025-05-27 10:00:00'),(2,'peter','peter@galana.example','$2y$10$abcdefghijklmnopqrstuuMXl0r3cWQ8bGzJ6m2Zq1W5n9d7yQe1K',1,'active','2025-05-28 09:00:00'),(3,'jane','jane@galana.example','plaintext',1,'inactive',NULL);

CREATE TABLE `user_roles` (`user_id` int(11) NOT NULL, `role_id` int(11) NOT NULL);
INSERT INTO `user_roles` (`user_id`, `role_id`) VALUES (1, 1), (2, 2), (3, 3);

INSERT INTO `clients` (`id`, `company_id`, `name`, `email`, `phone`, `address`, `kra_pin`, `created_at`) VALUES
(1, 1, 'JW-Mariot', 'accounts@jw.example', '0763000000', 'Chiromo Lane', 'p000111222q', '2025-06-10 12:00:00'),
(2, 1, 'O\'Brien & Sons', NULL, NULL, NULL, NULL, '2025-06-11 12:00:00');

INSERT INTO `document_types` (`id`, `name`) VALUES (1, 'Quotation'), (2, 'Invoice'), (3, 'LPO'), (4, 'Receipt'), (5, 'Delivery Note'), (6, 'Memo');

INSERT INTO `documents` (`id`, `document_number`, `document_type_id`, `company_id`, `client_id`, `user_id`, `title`, `description`, `issue_date`, `due_date`, `subtotal`, `tax_amount`, `discount_amount`, `total_amount`, `status`, `notes`, `terms_conditions`) VALUES
(1, 'QUO-170625-001', 1, 1, 1, 2, 'Chandeliers for lobby', 'Phase 1', '2025-06-17', '2025-07-17', 250000.00, 40000.00, 0.00, 290000.00, 'approved', 'Installation included', 'Valid 30 days'),
(2, 'INV-180625-001', 2, 1, 1, 2, 'Lobby lighting', NULL, '2025-06-18', '2025-07-18', 250000.00, 40000.00, 5000.00, 285000.00, 'pending_approval', NULL, 'Pay within 30 days'),
(3, 'REC-190625-001', 4, 1, 2, 3, 'Deposit', NULL, '2025-06-19', NULL, 100000.00, 0.00, 0.00, 100000.00, 'draft', NULL, NULL),
(4, 'MEM-1', 6, 1, NULL, 2, 'Internal memo', NULL, '2025-06-19', NULL, 0, 0, 0, 0, 'draft', NULL, NULL),
(5, 'QUO-170625-001', 1, 1, NULL, 99, 'Duplicate number', NULL, '2025-06-20', 'not a date', 10, 0, 0, 10, 'weird', NULL, NULL);

INSERT INTO `document_items` (`id`, `document_id`, `description`, `quantity`, `unit_price`, `tax_rate`, `discount_rate`, `amount`) VALUES
(1, 1, 'Crystal chandelier; 12-arm', 2.00, 125000.00, 16.00, 0.00, 290000.00),
(2, 2, 'Crystal chandelier; 12-arm', 2.00, 125000.00, 16.00, 0.00, 290000.00),
(3, 4, 'Memo line', 1, 0, 0, 0, 0);
