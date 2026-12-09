INSERT INTO users (id, email, email_key, display_name, role)
VALUES ('a0000000-0000-4000-8000-000000000001', 'mtsyatabu.0540@gmail.com', 'mtsyatabu0540@gmail.com', 'Operator MTs Yatabu', 'SUPER_ADMIN');

INSERT INTO audit_logs (id, actor_label, action, entity_type, entity_id, result, detail)
VALUES ('a0000000-0000-4000-8000-000000000002', 'bootstrap-manual', 'USER_CREATED', 'USER', 'a0000000-0000-4000-8000-000000000001', 'SUCCESS', 'peran=SUPER_ADMIN, perintah manual awal');