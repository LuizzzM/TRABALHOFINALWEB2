// Entrada serverless da Vercel. Se o app falhar ao iniciar, o erro real vai só para os logs
// do servidor; o cliente recebe uma resposta genérica (sem stack trace nem mensagens internas).
let handler;
try {
  handler = (await import('../backend/src/server.js')).default;
} catch (error) {
  console.error('Falha ao iniciar a API:', error);
  handler = (_req, res) => {
    res.status(503).json({ error: 'Serviço temporariamente indisponível' });
  };
}

export default handler;
