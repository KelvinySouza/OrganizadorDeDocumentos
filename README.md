# Organizador de Documentos com IA

> Projeto desenvolvido por Pleono — Dev Pleno

Este projeto é um organizador de documentos capaz de receber uma foto de documento, extrair texto via OCR, classificar o documento com IA e armazenar os metadados em um banco de dados.

## Arquitetura

- `backend/`: API em Node.js + Express para upload, OCR, análise de IA e armazenamento.
- `frontend/`: interface React para capturar/enviar fotos e visualizar documentos.

## Funcionalidades

- Upload de imagem a partir de câmera ou galeria.
- Extração de texto com OCR.
- Classificação e resumo com OpenAI.
- Armazenamento em banco de dados PostgreSQL.

## Configuração

1. Instalar dependências do backend:

```bash
cd backend
npm install
```

2. Instalar dependências do frontend:

```bash
cd ../frontend
npm install
```

3. Criar arquivo `.env` no `backend/` com as variáveis:

```env
DATABASE_URL=postgres://user:password@localhost:5432/documentos
OPENAI_API_KEY=sk-xxxx
OCR_PROVIDER=tesseract
OCR_SPACE_API_KEY=your_ocr_space_api_key
PORT=4000
NODE_ENV=development
```

4. Iniciar o backend:

```bash
cd backend
npm run start
```

5. Iniciar o frontend:

```bash
cd frontend
npm run start
```

## Executando com Docker

O projeto já inclui `Dockerfile` para `backend` e `frontend`, além de `docker-compose.yml`.

1. Defina as variáveis de ambiente no terminal ou em um arquivo `.env` no root:

```env
OPENAI_API_KEY=sk-xxxx
OCR_PROVIDER=tesseract
OCR_SPACE_API_KEY=your_ocr_space_api_key
```

2. Inicie os serviços:

```bash
docker compose up --build
```

3. Acesse:

- Frontend: http://localhost:3000
- Backend: http://localhost:4000

## GitHub Actions

O workflow de CI está em `.github/workflows/ci.yml`.
Ele:

- instala dependências backend e frontend
- builda o frontend
- valida o backend
- builda as imagens Docker
- publica imagens no GitHub Container Registry quando houver push para `main`

## Deploy sugerido

- Backend: Heroku, Railway, Vercel Serverless ou AWS Elastic Beanstalk.
- Banco de dados: PostgreSQL gerenciado.
- Frontend: Vercel, Netlify ou GitHub Pages (build estático).

## Observações

- O backend suporta OCR local com `tesseract` e OCR em nuvem via `OCR_SPACE_API_KEY`.
- O processamento de IA usa OpenAI. Configure corretamente `OPENAI_API_KEY`.
