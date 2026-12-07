const acesso = document.querySelector('#acesso');
const portaria = document.querySelector('#portaria');
const sessao = document.querySelector('#sessao');
const login = document.querySelector('#login');
const registro = document.querySelector('#registro');
const status = document.querySelector('#status');
const lista = document.querySelector('#saidas');
const dialogo = document.querySelector('#retorno');
const encerramento = document.querySelector('#encerramento');
const campoVeiculo = registro.elements.veiculo_id;
const campoKm = registro.elements.quilometragem_saida;
const numero = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const situacoes = { ABERTA: 'Aberta', ENCERRADA: 'Encerrada', CANCELADA: 'Cancelada' };
let veiculos = [];
let saidaSelecionada;
let sequenciaLista = 0;
let autenticado = false;

async function api(rota, metodo = 'GET', dados) {
    const opcoes = { method: metodo };
    if (dados !== undefined) {
        opcoes.headers = { 'Content-Type': 'application/json' };
        opcoes.body = JSON.stringify(dados);
    }
    let resposta;
    try {
        resposta = await fetch('/api' + rota, opcoes);
    } catch {
        throw new Error('Não foi possível conectar à API. Verifique a conexão e tente novamente.');
    }
    if (resposta.status === 204) return;
    const corpo = await resposta.json().catch(() => ({}));
    if (!resposta.ok) {
        const erro = new Error(corpo.erro || 'Não foi possível concluir a operação.');
        erro.status = resposta.status;
        throw erro;
    }
    return corpo.dados;
}

function mensagem(texto = '', erro = false, alvo = document.querySelector('#mensagem')) {
    alvo.textContent = texto;
    alvo.hidden = texto === '';
    alvo.classList.toggle('erro', erro);
}

function mostrarAcesso() {
    autenticado = false;
    sequenciaLista++;
    if (dialogo.open) dialogo.close();
    lista.replaceChildren();
    registro.reset();
    sessao.hidden = true;
    portaria.hidden = true;
    acesso.hidden = false;
}

function mostrarPortaria(usuario) {
    autenticado = true;
    document.querySelector('#nome-usuario').textContent = usuario?.nome || '';
    acesso.hidden = true;
    portaria.hidden = false;
    sessao.hidden = false;
}

function tratarErro(erro, alvo) {
    if (erro.status === 401 && autenticado) {
        mostrarAcesso();
        mensagem('Sessão encerrada. Entre novamente.', true);
    } else {
        mensagem(erro.message, true, alvo);
    }
}

function carregarOpcoes(campo, itens, placeholder, rotulo) {
    const valor = campo.value;
    campo.replaceChildren(new Option(placeholder, ''),
        ...itens.map(item => new Option(rotulo(item), item.id)));
    if (itens.some(item => String(item.id) === valor)) campo.value = valor;
}

async function carregarCadastros() {
    const [dadosVeiculos, motoristas] = await Promise.all([api('/veiculos'), api('/motoristas')]);
    veiculos = dadosVeiculos.filter(veiculo => veiculo.status === 'DISPONIVEL');
    carregarOpcoes(campoVeiculo, veiculos, 'Selecione o veículo', veiculo =>
        veiculo.placa + ' — ' + veiculo.marca + ' ' + veiculo.modelo);
    carregarOpcoes(registro.elements.motorista_id, motoristas, 'Selecione o motorista', motorista => motorista.nome);
}

function texto(tag, conteudo, classe) {
    const elemento = document.createElement(tag);
    elemento.textContent = conteudo;
    if (classe) elemento.className = classe;
    return elemento;
}

function cartao(saida) {
    const item = document.createElement('li');
    item.className = 'saida';
    const local = document.createElement('div');
    local.append(texto('strong', saida.placa), texto('span', saida.destino));
    const detalhes = document.createElement('div');
    const data = String(saida.data_hora_saida).slice(0, 16).replace('T', ' ');
    const [ano, mes, diaHora] = data.split('-');
    const [dia, hora] = diaHora.split(' ');
    detalhes.append(texto('span', saida.motorista),
        texto('span', dia + '/' + mes + '/' + ano + ' às ' + hora, 'detalhe'),
        texto('span', situacoes[saida.status], 'situacao'));
    item.append(local, detalhes);
    if (saida.status === 'ABERTA') {
        const botao = texto('button', 'Registrar retorno');
        botao.type = 'button';
        botao.setAttribute('aria-label', 'Registrar retorno de ' + saida.placa);
        botao.addEventListener('click', () => {
            saidaSelecionada = saida;
            encerramento.reset();
            encerramento.elements.quilometragem_retorno.min = saida.quilometragem_saida;
            mensagem('', false, document.querySelector('#erro-retorno'));
            dialogo.showModal();
        });
        item.append(botao);
    }
    return item;
}

async function carregarSaidas() {
    const consulta = ++sequenciaLista;
    const filtro = status.value ? '?status=' + encodeURIComponent(status.value) : '';
    const saidas = await api('/saidas' + filtro);
    if (consulta !== sequenciaLista) return;
    lista.replaceChildren(...saidas.map(cartao));
    document.querySelector('#sem-saidas').hidden = saidas.length > 0;
}

function enviar(formulario, operacao, alvo) {
    formulario.addEventListener('submit', async evento => {
        evento.preventDefault();
        const botao = formulario.querySelector('[type=submit]');
        if (botao.disabled) return;
        const dados = Object.fromEntries(new FormData(formulario));
        mensagem('', false, alvo);
        botao.disabled = true;
        try {
            await operacao(dados);
        } catch (erro) {
            tratarErro(erro, alvo);
        } finally {
            botao.disabled = false;
        }
    });
}

enviar(login, async dados => {
    const usuario = await api('/login', 'POST', dados);
    login.reset();
    mostrarPortaria(usuario);
    await Promise.all([carregarCadastros(), carregarSaidas()]);
});

campoVeiculo.addEventListener('change', () => {
    const veiculo = veiculos.find(item => String(item.id) === campoVeiculo.value);
    campoKm.value = veiculo?.quilometragem_atual ?? '';
    campoKm.min = veiculo?.quilometragem_atual ?? 0;
    if (veiculo) campoKm.setAttribute('title', numero.format(veiculo.quilometragem_atual) + ' km');
    else campoKm.removeAttribute('title');
});

enviar(registro, async dados => {
    await api('/saidas', 'POST', dados);
    registro.reset();
    campoKm.min = 0;
    campoKm.removeAttribute('title');
    mensagem('Saída registrada.');
    await Promise.all([carregarCadastros(), carregarSaidas()]);
});

enviar(encerramento, async dados => {
    await api('/saidas/' + saidaSelecionada.id + '/encerrar', 'PATCH', dados);
    dialogo.close();
    mensagem('Retorno registrado.');
    try {
        await Promise.all([carregarCadastros(), carregarSaidas()]);
    } catch (erro) {
        tratarErro(erro);
    }
}, document.querySelector('#erro-retorno'));

document.querySelector('#cancelar').addEventListener('click', () => dialogo.close());
status.addEventListener('change', () => carregarSaidas().catch(tratarErro));
document.querySelector('#sair').addEventListener('click', async evento => {
    const botao = evento.currentTarget;
    botao.disabled = true;
    try {
        await api('/logout', 'POST', {});
        mostrarAcesso();
        mensagem('Você saiu da portaria.');
    } catch (erro) {
        tratarErro(erro);
    } finally {
        botao.disabled = false;
    }
});

try {
    await carregarCadastros();
    mostrarPortaria();
    await carregarSaidas();
} catch (erro) {
    mostrarAcesso();
    if (erro.status !== 401) tratarErro(erro);
}
