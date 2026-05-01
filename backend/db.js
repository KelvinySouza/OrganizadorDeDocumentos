const { Pool } = require("pg");

// Configuração do pool de conexões
const poolConfig = {
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === "production" 
    ? { rejectUnauthorized: false } 
    : false,
  max: 20,                    // Máximo de conexões no pool
  idleTimeoutMillis: 30000,   // Timeout de conexões ociosas
  connectionTimeoutMillis: 2000, // Timeout de conexão
};

// Criar pool de conexões
const pool = new Pool(poolConfig);

// Event listeners para debugging
pool.on("error", (err) => {
  console.error("Erro inesperado no pool de conexões:", err.message);
});

pool.on("connect", () => {
  console.log("Nova conexão estabelecida com o banco");
});

/**
 * Testa a conexão com o banco de dados
 * @returns {Promise<boolean>}
 */
async function testConnection() {
  try {
    const client = await pool.connect();
    const result = await client.query("SELECT NOW()");
    client.release();
    console.log("Conexão com banco OK:", result.rows[0].now);
    return true;
  } catch (error) {
    console.error("Erro ao conectar no banco:", error.message);
    return false;
  }
}

/**
 * Inicializa o banco de dados - cria tabelas e índices
 * @returns {Promise<void>}
 */
async function initializeDatabase() {
  const client = await pool.connect();
  
  try {
    // Criar tabela de documentos
    await client.query(`
      CREATE TABLE IF NOT EXISTS documents (
        id SERIAL PRIMARY KEY,
        file_name TEXT NOT NULL,
        uploaded_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        doc_type TEXT,
        title TEXT,
        organization TEXT,
        date_detected TEXT,
        ocr_text TEXT,
        ai_summary TEXT,
        
        -- Índices para buscas frequentes
        CONSTRAINT idx_documents_doc_type_idx ON documents(doc_type),
        CONSTRAINT idx_documents_uploaded_at_idx ON documents(uploaded_at DESC)
      )
    `);

    console.log("Tabela documents verificada/criada");
  } finally {
    client.release();
  }
}

/**
 * Executa uma query com retry automático
 * @param {string} text - Query SQL
 * @param {array} values - Valores para a query
 * @returns {Promise<object>}
 */
async function queryWithRetry(text, values, maxRetries = 3) {
  let lastError;
  
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await pool.query(text, values);
    } catch (error) {
      lastError = error;
      console.warn(`Query falhou (tentativa ${attempt}/${maxRetries}):`, error.message);
      
      if (attempt < maxRetries) {
        await new Promise(resolve => setTimeout(resolve, 1000 * attempt));
      }
    }
  }
  
  throw lastError;
}

/**
 * Fecha todas as conexões do pool
 * @returns {Promise<void>}
 */
async function closePool() {
  await pool.end();
  console.log("Pool de conexões fechado");
}

module.exports = { 
  pool, 
  initializeDatabase, 
  testConnection,
  queryWithRetry,
  closePool
};
