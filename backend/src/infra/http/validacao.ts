import { BadRequestException, ValidationError, ValidationPipe } from '@nestjs/common';

/** Nomes dos campos como o usuário vê na tela. */
const ROTULOS: Record<string, string> = {
  nome: 'O nome',
  email: 'O e-mail',
  senha: 'A senha',
  descricao: 'A descrição',
  modalidade: 'A modalidade',
  documento: 'O documento',
  posicao: 'A posição',
  numero: 'O número da camisa',
  minuto: 'O minuto',
  tipo: 'O tipo',
  jogadorId: 'O jogador',
  usuarioId: 'A conta',
  motivo: 'O motivo',
  nivel: 'O nível',
  jogadores: 'O elenco',
  regulamento: 'O regulamento',
  formato: 'O formato',
  minJogadores: 'O mínimo de jogadores',
  maxJogadores: 'O máximo de jogadores',
  pontosVitoria: 'Os pontos por vitória',
  pontosEmpate: 'Os pontos por empate',
  pontosDerrota: 'Os pontos por derrota',
  criteriosDesempate: 'Os critérios de desempate',
  idaEVolta: 'A opção de ida e volta',
  numeroGrupos: 'O número de grupos',
  amarelosParaSuspensao: 'Os amarelos para suspensão',
  jogosSuspensaoVermelho: 'Os jogos de suspensão por vermelho',
  visibilidade: 'A visibilidade',
  modoInscricao: 'O modo de inscrição',
  penaltisMandante: 'Os pênaltis do mandante',
  penaltisVisitante: 'Os pênaltis do visitante',
};

const rotulo = (campo: string) => ROTULOS[campo] ?? `O campo "${campo}"`;

/** Traduz uma mensagem padrão do class-validator (em inglês) para português. */
export function traduzirMensagem(campo: string, mensagem: string): string {
  const r = rotulo(campo);
  const regras: [RegExp, (m: RegExpMatchArray) => string][] = [
    [/must be longer than or equal to (\d+) characters?/, (m) => `${r} deve ter pelo menos ${m[1]} caracteres`],
    [/must be shorter than or equal to (\d+) characters?/, (m) => `${r} deve ter no máximo ${m[1]} caracteres`],
    [/must not be less than (-?\d+)/, (m) => `${r} deve ser no mínimo ${m[1]}`],
    [/must not be greater than (-?\d+)/, (m) => `${r} deve ser no máximo ${m[1]}`],
    [/must be an integer number/, () => `${r} deve ser um número inteiro`],
    [/must be a number/, () => `${r} deve ser um número`],
    [/must be a string/, () => `${r} deve ser um texto`],
    [/must be a boolean value/, () => `${r} deve ser verdadeiro ou falso`],
    [/must be an array/, () => `${r} deve ser uma lista`],
    [/must contain no more than (\d+) elements/, (m) => `${r} pode ter no máximo ${m[1]} itens`],
    [/must contain at least (\d+) elements/, (m) => `${r} deve ter pelo menos ${m[1]} itens`],
    [/should not be empty/, () => `${r} não pode ficar vazio`],
    [/must be an email/, () => 'E-mail inválido'],
    [/must be a UUID/, () => `${r} é inválido`],
    [/must be one of the following values: (.+)/, (m) => `${r} deve ser um destes valores: ${m[1]}`],
    [/should not exist/, () => `O campo "${campo}" não é aceito`],
  ];
  for (const [padrao, montar] of regras) {
    const m = mensagem.match(padrao);
    if (m) return montar(m);
  }
  // mensagem já em português (definida no DTO) ou desconhecida
  return /[a-z]+ must |should not|property .* should/.test(mensagem) ? `${r} é inválido` : mensagem;
}

/** Achata a árvore de erros (campos aninhados incluídos) em frases em português. */
function coletar(erros: ValidationError[], contexto = ''): string[] {
  return erros.flatMap((e) => {
    const proprias = Object.values(e.constraints ?? {}).map((msg) => {
      // "property x should not exist" traz o nome do campo na própria frase
      const campo = msg.match(/^property (\S+) should not exist/)?.[1] ?? e.property;
      const frase = traduzirMensagem(campo, msg);
      return contexto ? `${contexto}: ${frase.charAt(0).toLowerCase()}${frase.slice(1)}` : frase;
    });
    // itens de lista têm o índice como "property": os erros dentro deles viram "Jogador N: ..."
    const contextoDosFilhos = /^\d+$/.test(e.property) ? `Jogador ${Number(e.property) + 1}` : contexto;
    return [...proprias, ...coletar(e.children ?? [], contextoDosFilhos)];
  });
}

/** ValidationPipe do app: mesmas regras de antes, mas com as mensagens em português. */
export function criarPipeDeValidacao(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    exceptionFactory: (erros) => new BadRequestException(coletar(erros).join('; ') || 'Dados inválidos'),
  });
}
