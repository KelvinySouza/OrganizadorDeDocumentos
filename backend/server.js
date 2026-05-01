require("dotenv").config();
const express = require("express");
const cors = require("cors");
const multer = require("multer");
const fs = require("fs");
const fsPromises = require("fs/promises");
const path = require("path");
const { createWorker } = require("@tesseract.js/node");
const { Configuration, OpenAIApi } = require("openai");
const { pool, initializeDatabase } = require("./db");

// Configuração inicial
const app = express();
const PORT = process.env.PORT || 4000;
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
const UPLOAD_DIR = path.join(__dirname, "uploads");

// Criar diretório de uploads se não existir
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

// Configuração do multer para upload de arquivos
const upload = multer({
  dest: UPLOAD_DIR,
  limits: { fileSize: MAX_FILE_SIZE },
  fileFilter: (req, file, cb) => {
    const allowedMimes = ["image/jpeg", "image/png", "image/gif", "image/webp"];
    if (allowedMimes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("Tipo de arquivo não suportado. Use JPEG, PNG, GIF ou WebP."));
    }
  },
});

// Variáveis de ambiente
const config = {
  ocrProvider: process.env.OCR_PROVIDER || "tesseract",
  ocrSpaceApiKey: process.env.OCR_SPACE_API_KEY,
  openaiApiKey: process.env.OPENAI_API_KEY,
};

// Validação de variáveis obrigatórias
if (!config.openaiApiKey) {
  console.error("ERRO: OPENAI_API_KEY não está definida no arquivo .env");
  process.exit(1);
}

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(UPLOAD_DIR));

// Inicialização do OpenAI
const openai = new OpenAIApi(
  new Configuration({ apiKey: config.openaiApiKey })
);

// Worker Tesseract (inicialização lazy)
let tesseractWorker = null;

async function initTesseract() {
  if (!tesseractWorker) {
    tesseractWorker = await createWorker();
    await tesseractWorker.loadLanguage("eng+spa");
    await tesseractWorker.initialize("eng+spa");
    console.log("Tesseract OCR inicializado");
  }
  return tesseractWorker;
}

/**
 * Extrai texto de imagem usando Tesseract local
 * @param {string} filePath - Caminho do arquivo de imagem
 * @returns {Promise<string>} Texto extraído
 */
async function extractTextWithTesseract(filePath) {
  const worker = await initTesseract();
  const { data } = await worker.recognize(filePath);
  return data.text.trim();
}

/**
 * Extrai texto de imagem usando OCR.space (nuvem)
 * @param {string} filePath - Caminho do arquivo de imagem
 * @returns {Promise<string>} Texto extraído
 */
async function extractTextWithCloudOcr(filePath) {
  if (!config.ocrSpaceApiKey) {
    throw new Error("OCR_SPACE_API_KEY não configurado para OCR em nuvem");
  }

  const formData = new FormData();
  formData.append("language", "por");
  formData.append("isOverlayRequired", "false");
  formData.append("file", fs.createReadStream(filePath));

  const response = await fetch("https://api.ocr.space/parse/image", {
    method: "POST",
    headers: { apikey: config.ocrSpaceApiKey },
    body: formData,
  });

  const data = await response.json();
  
  if (data.IsErroredOnProcessing) {
    throw new Error(data.ErrorMessage[0] || "Erro no processamento OCR");
  }
  
  if (!data?.ParsedResults?.[0]?.ParsedText) {
    throw new Error("Nenhum texto encontrado na imagem");
  }

  return data.ParsedResults[0].ParsedText.trim();
}

/**
 * Seleciona provedor de OCR baseado na configuração
 * @param {string} filePath - Caminho do arquivo
 * @returns {Promise<string>} Texto extraído
 */
async function extractText(filePath) {
  if (config.ocrProvider === "ocr_space") {
    return extractTextWithCloudOcr(filePath);
  }
  return extractTextWithTesseract(filePath);
}

/**
 * Analisa documento usando OpenAI para extrair metadados
 * @param {string} ocrText - Texto extraído por OCR
 * @returns {Promise<object>} Metadados extraídos
 */
async function analyzeDocument(ocrText) {
  if (!ocrText || ocrText.length < 10) {
    return getDefaultMetadata("Texto insuficiente para análise");
  }

  const prompt = `Analise o texto extraído por OCR de um documento e retorne um JSON com as seguintes chaves:
- doc_type: tipo de documento (ex: CPF, RG, Nota Fiscal, Contrato, Boleto, Recibo, etc)
- title: título resumido do documento
- organization: organização/empresa relacionada
- date_detected: data encontrada no documento (formato YYYY-MM-DD ou "Não identificada")
- ai_summary: resumo curto do conteúdo (max 200 caracteres)

Texto OCR:
${ocrText.substring(0, 3000)}

Responda apenas com JSON válido, sem texto adicional.`;

  try {
    const completion = await openai.createChatCompletion({
      model: "gpt-3.5-turbo",
      messages: [
        { 
          role: "system", 
          content: "Você é um assistente que organiza documentos e retorna JSON válido." 
        },
        { role: "user", content: prompt },
      ],
      max_tokens: 500,
      temperature: 0.3,
    });

    const text = completion.data.choices[0].message?.content || "";
    return parseAiResponse(text, ocrText);
  } catch (error) {
    console.error("Erro na análise OpenAI:", error.message);
    return getDefaultMetadata(ocrText);
  }
}

/**
 * Parseia resposta da OpenAI buscando JSON válido
 * @param {string} text - Texto da resposta
 * @param {string} ocrText - Texto original OCR
 * @returns {object} Metadados parseados
 */
function parseAiResponse(text, ocrText) {
  try {
    // Procura por JSON na resposta
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      return {
        doc_type: parsed.doc_type || "Desconhecido",
        title: parsed.title || "Documento sem título",
        organization: parsed.organization || "Não identificada",
        date_detected: parsed.date_detected || "Não identificada",
        ai_summary: parsed.ai_summary?.substring(0, 500) || ocrText.substring(0, 200),
      };
    }
  } catch (error) {
    console.error("Erro ao parsear resposta da IA:", error.message);
  }
  return getDefaultMetadata(ocrText);
}

/**
 * Retorna metadados padrão em caso de erro
 * @param {string} ocrText - Texto OCR
 * @returns {object} Metadados padrão
 */
function getDefaultMetadata(ocrText) {
  return {
    doc_type: "Desconhecido",
    title: "Documento processado",
    organization: "Não identificada",
    date_detected: "Não identificada",
    ai_summary: ocrText?.substring(0, 200) || "Processado via OCR",
  };
}

/**
 * Remove arquivo temporário
 * @param {string} filePath - Caminho do arquivo
 */
async function cleanupFile(filePath) {
  try {
    await fsPromises.unlink(filePath);
  } catch (error) {
    console.warn("Não foi possível remover arquivo temporário:", error.message);
  }
}

// ================== ROTAS ==================

/**
 * POST /api/upload
 * Upload e processamento de documento
 */
app.post("/api/upload", upload.single("document"), async (req, res) => {
  try {
    // Validação de arquivo
    if (!req.file) {
      return res.status(400).json({ error: "Nenhum arquivo enviado" });
    }

    if (req.file.mimetype && !req.file.mimetype.startsWith("image/")) {
      await cleanupFile(req.file.path);
      return res.status(400).json({ error: "Arquivo deve ser uma imagem" });
    }

    console.log(`Processando: ${req.file.originalname}`);

    // Extração de texto via OCR
    const ocrText = await extractText(req.file.path);
    
    if (!ocrText || ocrText.length < 5) {
      await cleanupFile(req.file.path);
      return res.status(400).json({ 
        error: "Não foi possível extrair texto da imagem" 
      });
    }

    // Análise com IA
    const analysis = await analyzeDocument(ocrText);

    // Persistência no banco
    const insertQuery = `
      INSERT INTO documents (file_name, doc_type, title, organization, date_detected, ocr_text, ai_summary)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING id, file_name, doc_type, title, organization, date_detected, ai_summary, uploaded_at
    `;

    const values = [
      req.file.originalname,
      analysis.doc_type,
      analysis.title,
      analysis.organization,
      analysis.date_detected,
      ocrText,
      analysis.ai_summary,
    ];

    const result = await pool.query(insertQuery, values);
    
    // Limpeza do arquivo temporário
    await cleanupFile(req.file.path);

    console.log(`Processado: ${req.file.originalname} -> ${analysis.doc_type}`);

    res.status(201).json({ document: result.rows[0] });
  } catch (error) {
    console.error("Erro no processamento:", error);
    
    // Limpeza em caso de erro
    if (req.file?.path) {
      await cleanupFile(req.file.path);
    }

    res.status(500).json({ 
      error: "Erro ao processar documento",
      details: process.env.NODE_ENV === "development" ? error.message : undefined
    });
  }
});

/**
 * GET /api/documents
 * Lista todos os documentos
 */
app.get("/api/documents", async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT id, file_name, doc_type, title, organization, date_detected, ai_summary, uploaded_at
      FROM documents 
      ORDER BY uploaded_at DESC
      LIMIT 100
    `);
    res.json({ documents: result.rows });
  } catch (error) {
    console.error("Erro ao buscar documentos:", error);
    res.status(500).json({ error: "Erro ao buscar documentos" });
  }
});

/**
 * GET /api/documents/:id
 * Retorna um documento específico
 */
app.get("/api/documents/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query(
      "SELECT * FROM documents WHERE id = $1",
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Documento não encontrado" });
    }

    res.json({ document: result.rows[0] });
  } catch (error) {
    console.error("Erro ao buscar documento:", error);
    res.status(500).json({ error: "Erro ao buscar documento" });
  }
});

/**
 * DELETE /api/documents/:id
 * Remove um documento
 */
app.delete("/api/documents/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query(
      "DELETE FROM documents WHERE id = $1 RETURNING id",
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Documento não encontrado" });
    }

    res.json({ message: "Documento removido com sucesso" });
  } catch (error) {
    console.error("Erro ao remover documento:", error);
    res.status(500).json({ error: "Erro ao remover documento" });
  }
});

/**
 * GET /api/health
 * Health check endpoint
 */
app.get("/api/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ 
      status: "healthy", 
      timestamp: new Date().toISOString(),
      ocrProvider: config.ocrProvider 
    });
  } catch (error) {
    res.status(503).json({ status: "unhealthy", error: error.message });
  }
});

// Middleware de tratamento de erros
app.use((err, req, res, next) => {
  console.error("Erro não tratado:", err);
  
  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      return res.status(400).json({ error: "Arquivo muito grande (máx 10MB)" });
    }
    return res.status(400).json({ error: err.message });
  }
  
  res.status(500).json({ error: "Erro interno do servidor" });
});

// ================== INICIALIZAÇÃO ==================

async function startServer() {
  try {
    console.log("Inicializando banco de dados...");
    await initializeDatabase();
    console.log("Banco de dados conectado");

    // Inicializar Tesseract apenas se for o provider configurado
    if (config.ocrProvider === "tesseract") {
      await initTesseract();
    }

    app.listen(PORT, () => {
      console.log(`🚀 Backend rodando em http://localhost:${PORT}`);
      console.log(`📝 OCR Provider: ${config.ocrProvider}`);
      console.log(`🔧 Ambiente: ${process.env.NODE_ENV || "development"}`);
    });
  } catch (error) {
    console.error("Falha ao iniciar servidor:", error);
    process.exit(1);
  }
}

startServer();
