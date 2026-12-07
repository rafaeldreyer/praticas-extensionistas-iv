REVOKE ALL PRIVILEGES ON controle_frota.* FROM 'frota_api'@'%';
GRANT SELECT ON controle_frota.* TO 'frota_api'@'%';
GRANT INSERT, UPDATE ON controle_frota.saida_veiculo TO 'frota_api'@'%';
GRANT UPDATE ON controle_frota.veiculo TO 'frota_api'@'%';
