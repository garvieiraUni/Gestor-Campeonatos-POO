import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { Response } from 'express';
import {
  AcessoNegadoError,
  ConflitoDeVersaoError,
  CredenciaisInvalidasError,
  ErroDeDominio,
  NaoEncontradoError,
  RegraDeNegocioError,
} from '../../domain';

/** Nome do erro em português para cada status HTTP (o frontend usa só a `mensagem`). */
const NOME_POR_STATUS: Record<number, string> = {
  400: 'RequisicaoInvalida',
  401: 'NaoAutenticado',
  403: 'AcessoNegado',
  404: 'NaoEncontrado',
  405: 'MetodoNaoPermitido',
  409: 'Conflito',
  413: 'RequisicaoGrandeDemais',
  422: 'RegraDeNegocio',
  429: 'MuitasRequisicoes',
};

/** Mensagens que o NestJS/Express geram sozinhos (em inglês) e que viram português. */
const MENSAGEM_PADRAO: Record<number, string> = {
  400: 'Requisição inválida',
  401: 'Faça login para continuar',
  403: 'Você não tem permissão para fazer isso',
  404: 'Não encontrado',
  405: 'Método não permitido',
  409: 'Conflito: outra pessoa alterou os mesmos dados',
  413: 'Os dados enviados são grandes demais',
  429: 'Muitas requisições. Tente de novo em instantes',
};

const INGLES_PADRAO = /^(Bad Request|Unauthorized|Forbidden|Not Found|Method Not Allowed|Conflict|Payload Too Large|Too Many Requests|Internal Server Error)$/i;

/** Traduz mensagens técnicas em inglês que não vêm das nossas regras. */
export function traduzirMensagemHttp(status: number, mensagem: string | undefined): string {
  if (!mensagem || INGLES_PADRAO.test(mensagem)) return MENSAGEM_PADRAO[status] ?? 'Erro na requisição';
  const rota = mensagem.match(/^Cannot (GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS) (.+)$/);
  if (rota) return `Rota não encontrada: ${rota[2]}`;
  // corpo JSON quebrado, vindo do analisador do Express
  if (status === 400 && /JSON|Unexpected (token|end)|position \d+/i.test(mensagem)) return 'O corpo da requisição não é um JSON válido';
  if (status === 413 || /request entity too large/i.test(mensagem)) return MENSAGEM_PADRAO[413];
  return mensagem;
}

/** Traduz erros do domínio em respostas HTTP com uma mensagem clara para o frontend. */
@Catch()
export class FiltroDeErros implements ExceptionFilter {
  private readonly logger = new Logger('Erros');

  catch(erro: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();

    if (erro instanceof ErroDeDominio) {
      const status =
        erro instanceof ConflitoDeVersaoError
          ? HttpStatus.CONFLICT
          : erro instanceof NaoEncontradoError
            ? HttpStatus.NOT_FOUND
            : erro instanceof AcessoNegadoError
              ? HttpStatus.FORBIDDEN
              : erro instanceof CredenciaisInvalidasError
                ? HttpStatus.UNAUTHORIZED
                : erro instanceof RegraDeNegocioError
                  ? HttpStatus.UNPROCESSABLE_ENTITY
                  : HttpStatus.BAD_REQUEST;
      res.status(status).json({ status, erro: erro.name, mensagem: erro.message });
      return;
    }

    if (erro instanceof HttpException) {
      const status = erro.getStatus();
      const corpo = erro.getResponse() as string | { message?: string | string[] };
      const bruta = typeof corpo === 'string' ? corpo : corpo.message;
      const msg = Array.isArray(bruta) ? bruta.map((m) => traduzirMensagemHttp(status, m)).join('; ') : traduzirMensagemHttp(status, bruta);
      res.status(status).json({ status, erro: NOME_POR_STATUS[status] ?? 'ErroNaRequisicao', mensagem: msg });
      return;
    }

    // erros do Express (ex.: corpo JSON inválido) chegam com `status`/`statusCode` e sem ser HttpException
    const doExpress = erro as { status?: number; statusCode?: number; message?: string } | null;
    const statusExpress = doExpress?.status ?? doExpress?.statusCode;
    if (typeof statusExpress === 'number' && statusExpress >= 400 && statusExpress < 500) {
      res.status(statusExpress).json({
        status: statusExpress,
        erro: NOME_POR_STATUS[statusExpress] ?? 'ErroNaRequisicao',
        mensagem: traduzirMensagemHttp(statusExpress, doExpress?.message),
      });
      return;
    }

    this.logger.error(erro);
    res.status(500).json({ status: 500, erro: 'ErroInterno', mensagem: 'Erro inesperado no servidor' });
  }
}
