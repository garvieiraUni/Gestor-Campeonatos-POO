import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { Jogador } from '../../src/domain';
import { configurarApp } from '../../src/main';

/** Nenhuma mensagem devolvida pela API pode ficar em inglês. */
describe('Mensagens de erro em português (e2e)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  let token: string;

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      imports: [AppModule.configurar({ persistencia: 'memoria', jwtSecret: 'teste', semearDemo: false })],
    }).compile();
    app = configurarApp(modulo.createNestApplication());
    await app.init();
    http = request(app.getHttpServer());
    token = (await http.post('/api/auth/registrar').send({ nome: 'Ana', email: 'ana@teste.com', senha: '123456' })).body.token;
  });

  afterAll(() => app.close());

  const auth = () => ({ Authorization: `Bearer ${token}` });
  const INGLES = /\b(must|should|expected|Unauthorized|Forbidden|Not Found|Bad Request|Cannot|Unexpected|property|string|number|array)\b/;

  it('validação de campos: nome curto, tipos errados e campos desconhecidos', async () => {
    const r = await http.post('/api/campeonatos').set(auth()).send({ nome: 'X', descricao: 123, inventado: true });
    expect(r.status).toBe(400);
    expect(r.body.mensagem).toContain('O nome deve ter pelo menos 3 caracteres');
    expect(r.body.mensagem).toContain('A descrição deve ser um texto');
    expect(r.body.mensagem).toContain('O campo "inventado" não é aceito');
    expect(r.body.mensagem).not.toMatch(INGLES);
  });

  it('validação de números e opções do regulamento', async () => {
    const r = await http
      .post('/api/campeonatos')
      .set(auth())
      .send({ nome: 'Copa', regulamento: { minJogadores: 0, pontosVitoria: 99, formato: 'XYZ', idaEVolta: 'sim' } });
    expect(r.status).toBe(400);
    expect(r.body.mensagem).toContain('O mínimo de jogadores deve ser no mínimo 1');
    expect(r.body.mensagem).toContain('Os pontos por vitória deve ser no máximo 10');
    expect(r.body.mensagem).toContain('O formato deve ser um destes valores');
    expect(r.body.mensagem).not.toMatch(INGLES);
  });

  it('erros dentro do elenco indicam o jogador', async () => {
    const c = await http.post('/api/campeonatos').set(auth()).send({ nome: 'Copa Elenco', modoInscricao: 'LIVRE' });
    const r = await http
      .post(`/api/campeonatos/${c.body.id}/inscricao`)
      .set(auth())
      .send({ nome: 'Time', jogadores: [{ nome: 'A', numero: 1, documento: 'd1' }] });
    expect(r.status).toBe(400);
    expect(r.body.mensagem).toContain('Jogador 1: o nome deve ter pelo menos 2 caracteres');
    expect(r.body.mensagem).not.toMatch(INGLES);
  });

  it('identificador inválido na URL', async () => {
    const r = await http.get('/api/campeonatos/abc');
    expect(r.status).toBe(400);
    expect(r.body.mensagem).toBe('Identificador inválido');
  });

  it('sem login, rota inexistente e JSON quebrado', async () => {
    const semLogin = await http.post('/api/campeonatos').send({ nome: 'Sem login' });
    expect(semLogin.status).toBe(401);
    expect(semLogin.body.mensagem).toBe('Faça login para continuar');
    expect(semLogin.body.erro).toBe('NaoAutenticado');

    const rota = await http.get('/api/nao-existe');
    expect(rota.status).toBe(404);
    expect(rota.body.mensagem).toBe('Rota não encontrada: /api/nao-existe');

    const json = await http.post('/api/auth/login').set('Content-Type', 'application/json').send('{ quebrado');
    expect(json.status).toBe(400);
    expect(json.body.mensagem).toBe('O corpo da requisição não é um JSON válido');
  });

  it('posição do jogador só aceita as opções de futebol', async () => {
    const c = await http.post('/api/campeonatos').set(auth()).send({ nome: 'Copa Posições', regulamento: { minJogadores: 1 } });
    const eq = await http.post(`/api/campeonatos/${c.body.id}/equipes`).set(auth()).send({ nome: 'Time A' });
    const url = `/api/campeonatos/${c.body.id}/equipes/${eq.body.equipes[0].id}/jogadores`;

    const ruim = await http.post(url).set(auth()).send({ nome: 'Fulano', numero: 1, documento: 'f1', posicao: 'Pivô' });
    expect(ruim.status).toBe(400);
    expect(ruim.body.mensagem).toBe('A posição deve ser: Goleiro, Zagueiro, Meio, Atacante');

    const boa = await http.post(url).set(auth()).send({ nome: 'Fulano', numero: 1, documento: 'f1', posicao: 'Atacante' });
    expect(boa.status).toBe(201);
    expect(boa.body.equipes[0].jogadores[0].posicao).toBe('Atacante');
  });

  it('o domínio também recusa posição fora da lista, mas aceita sem posição', () => {
    expect(() => Jogador.criar({ nome: 'Fulano', numero: 1, documento: 'd', posicao: 'Ala' })).toThrow('A posição deve ser uma destas');
    expect(Jogador.criar({ nome: 'Fulano', numero: 1, documento: 'd' }).posicao).toBeNull();
    expect(Jogador.criar({ nome: 'Fulano', numero: 1, documento: 'd', posicao: 'Meio' }).posicao).toBe('Meio');
  });
});
