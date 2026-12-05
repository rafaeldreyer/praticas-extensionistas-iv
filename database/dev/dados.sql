-- Dados fictícios para um banco local novo.
USE controle_frota;

INSERT INTO usuario (nome, email, senha_hash, perfil)
VALUES ('Porteiro de teste', 'portaria@example.test',
        '$2y$10$XlEEISyts5/SB/hJ4pclJ.6aqI.fPlGZFzvdv2kkVmNF6Nh/JOsTW', 'PORTEIRO');

INSERT INTO funcionario (nome, matricula, cpf, numero_cnh, categoria_cnh, validade_cnh)
VALUES
    ('Motorista de teste', 'TESTE-001', '00000000001', 'TESTE-001', 'AB', '2099-12-31'),
    ('Motorista com CNH vencida', 'TESTE-002', '00000000002', 'TESTE-002', 'B', '2000-01-01'),
    ('Motorista de moto', 'TESTE-003', '00000000003', 'TESTE-003', 'A', '2099-12-31');

INSERT INTO veiculo (placa, tipo, marca, modelo, ano_fabricacao, categoria_cnh_minima, quilometragem_atual, status)
VALUES
    ('ABC1D23', 'CARRO', 'Marca de teste', 'Carro', 2022, 'B', 100, 'DISPONIVEL'),
    ('ABC1D24', 'MOTO', 'Marca de teste', 'Moto', 2023, 'A', 50, 'MANUTENCAO');
