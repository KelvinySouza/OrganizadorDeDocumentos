import React, { useEffect, useState, useCallback } from "react";
import axios from "axios";

// API configuration
const API_BASE_URL = process.env.REACT_APP_API_URL || "http://localhost:4000/api";
const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
  headers: {
    "Content-Type": "application/json",
  },
});

// Interceptor para tratamento de erros
api.interceptors.response.use(
  (response) => response,
  (error) => {
    console.error("Erro na requisição:", error.response?.data || error.message);
    return Promise.reject(error);
  }
);

/**
 * Componente principal da aplicação
 */
function App() {
  const [documents, setDocuments] = useState([]);
  const [selectedFile, setSelectedFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [status, setStatus] = useState({ type: "", message: "" });
  const [loading, setLoading] = useState(false);
  const [expandedDoc, setExpandedDoc] = useState(null);

  // Carrega documentos ao iniciar
  useEffect(() => {
    fetchDocuments();
  }, []);

  /**
   * Busca documentos do backend
   */
  const fetchDocuments = async () => {
    try {
      setStatus({ type: "loading", message: "Carregando documentos..." });
      const response = await api.get("/documents");
      setDocuments(response.data.documents || []);
      setStatus({ type: "", message: "" });
    } catch (error) {
      console.error("Erro ao buscar documentos:", error);
      setStatus({
        type: "error",
        message: "Falha ao carregar documentos. Tente novamente.",
      });
    }
  };

  /**
   * Cria URL de preview para imagem selecionada
   */
  const handleFileSelect = useCallback((event) => {
    const file = event.target.files[0];
    if (!file) return;

    // Valida tipo de arquivo
    if (!file.type.startsWith("image/")) {
      setStatus({ type: "error", message: "Selecione uma imagem válida" });
      return;
    }

    // Valida tamanho (10MB)
    if (file.size > 10 * 1024 * 1024) {
      setStatus({ type: "error", message: "Arquivo muito grande (máx 10MB)" });
      return;
    }

    setSelectedFile(file);
    setPreview(URL.createObjectURL(file));
    setStatus({ type: "", message: "" });
  }, []);

  /**
   * Envia documento para processamento
   */
  const handleUpload = async (event) => {
    event.preventDefault();

    if (!selectedFile) {
      setStatus({ type: "error", message: "Selecione uma imagem primeiro" });
      return;
    }

    setLoading(true);
    setStatus({ type: "loading", message: "Processando documento..." });

    try {
      const formData = new FormData();
      formData.append("document", selectedFile);

      const response = await api.post("/upload", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      setStatus({
        type: "success",
        message: `Documento "${response.data.document.title}" processado com sucesso!`,
      });

      // Atualiza lista e limpa formulário
      setSelectedFile(null);
      setPreview(null);
      fetchDocuments();
    } catch (error) {
      const errorMessage =
        error.response?.data?.error || "Erro ao processar documento";
      setStatus({ type: "error", message: errorMessage });
    } finally {
      setLoading(false);
    }
  };

  /**
   * Remove documento
   */
  const handleDelete = async (id) => {
    if (!window.confirm("Tem certeza que deseja remover este documento?")) {
      return;
    }

    try {
      await api.delete(`/documents/${id}`);
      setStatus({ type: "success", message: "Documento removido" });
      fetchDocuments();
    } catch (error) {
      setStatus({ type: "error", message: "Erro ao remover documento" });
    }
  };

  /**
   * Formata data para exibição
   */
  const formatDate = (dateString) => {
    if (!dateString) return "—";
    const date = new Date(dateString);
    return date.toLocaleDateString("pt-BR", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  return (
    <div style={styles.container}>
      <header style={styles.header}>
        <h1 style={styles.title}>📄 Organizador de Documentos</h1>
        <p style={styles.subtitle}>
          Envie fotos de documentos para extrair texto e classificar com IA
        </p>
      </header>

      <main style={styles.main}>
        {/* Formulário de Upload */}
        <section style={styles.uploadSection}>
          <form onSubmit={handleUpload} style={styles.uploadForm}>
            <div style={styles.fileInputWrapper}>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleFileSelect}
                style={styles.fileInput}
                id="file-input"
              />
              
              {preview ? (
                <div style={styles.previewContainer}>
                  <img src={preview} alt="Preview" style={styles.preview} />
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFile(null);
                      setPreview(null);
                    }}
                    style={styles.previewRemove}
                  >
                    ✕
                  </button>
                </div>
              ) : (
                <label htmlFor="file-input" style={styles.fileLabel}>
                  <span style={styles.fileIcon}>📷</span>
                  <span>
                    {selectedFile ? selectedFile.name : "Clique ou captures una foto"}
                  </span>
                </label>
              )}
            </div>

            <button
              type="submit"
              disabled={!selectedFile || loading}
              style={{
                ...styles.uploadButton,
                ...(loading ? styles.uploadButtonDisabled : {}),
              }}
            >
              {loading ? "Processando..." : "Enviar Documento"}
            </button>
          </form>

          {/* Status Messages */}
          {status.message && (
            <div
              style={{
                ...styles.status,
                ...(status.type === "error"
                  ? styles.statusError
                  : status.type === "success"
                  ? styles.statusSuccess
                  : styles.statusLoading),
              }}
            >
              {status.type === "loading" && "⏳ "}
              {status.type === "success" && "✅ "}
              {status.type === "error" && "❌ "}
              {status.message}
            </div>
          )}
        </section>

        {/* Lista de Documentos */}
        <section style={styles.documentsSection}>
          <div style={styles.documentsHeader}>
            <h2 style={styles.sectionTitle}>
              📚 Documentos Processados ({documents.length})
            </h2>
            <button onClick={fetchDocuments} style={styles.refreshButton}>
              ���� Atualizar
            </button>
          </div>

          {documents.length === 0 ? (
            <div style={styles.emptyState}>
              <span style={styles.emptyIcon}>📭</span>
              <p>Nenhum documento processado ainda</p>
              <p style={styles.emptyHint}>
                Envie a primeira foto de um documento!
              </p>
            </div>
          ) : (
            <div style={styles.documentsList}>
              {documents.map((doc) => (
                <article key={doc.id} style={styles.documentCard}>
                  <div style={styles.docHeader}>
                    <h3 style={styles.docTitle}>{doc.title || doc.file_name}</h3>
                    <button
                      onClick={() => handleDelete(doc.id)}
                      style={styles.deleteButton}
                      title="Remover documento"
                    >
                      🗑️
                    </button>
                  </div>

                  <div style={styles.docMeta}>
                    <span style={styles.badge}>{doc.doc_type || "Desconhecido"}</span>
                    {doc.organization && (
                      <span style={styles.metaItem}>🏢 {doc.organization}</span>
                    )}
                    {doc.date_detected && doc.date_detected !== "Não identificada" && (
                      <span style={styles.metaItem}>📅 {doc.date_detected}</span>
                    )}
                  </div>

                  {doc.ai_summary && (
                    <p style={styles.docSummary}>
                      <strong>Resumo:</strong> {doc.ai_summary}
                    </p>
                  )}

                  <button
                    onClick={() =>
                      setExpandedDoc(expandedDoc === doc.id ? null : doc.id)
                    }
                    style={styles.expandButton}
                  >
                    {expandedDoc === doc.id ? "▲ Ocultar OCR" : "▼ Ver texto OCR"}
                  </button>

                  {expandedDoc === doc.id && (
                    <details open style={styles.ocrDetails}>
                      <summary style={styles.ocrSummary}>Texto OCR completo</summary>
                      <pre style={styles.ocrText}>{doc.ocr_text}</pre>
                    </details>
                  )}

                  <p style={styles.uploadDate}>
                    Enviado em {formatDate(doc.uploaded_at)}
                  </p>
                </article>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

// Styles inline profissional
const styles = {
  container: {
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    maxWidth: 900,
    margin: "0 auto",
    padding: "24px 16px",
    backgroundColor: "#fafafa",
    minHeight: "100vh",
  },
  header: {
    textAlign: "center",
    marginBottom: 32,
  },
  title: {
    fontSize: "2rem",
    color: "#1a1a2e",
    marginBottom: 8,
  },
  subtitle: {
    color: "#666",
    fontSize: "1rem",
  },
  main: {
    display: "flex",
    flexDirection: "column",
    gap: 32,
  },
  uploadSection: {
    backgroundColor: "#fff",
    padding: 24,
    borderRadius: 12,
    boxShadow: "0 2px 8px rgba(0,0,0,0.08)",
  },
  uploadForm: {
    display: "flex",
    flexDirection: "column",
    gap: 16,
  },
  fileInputWrapper: {
    position: "relative",
  },
  fileInput: {
    display: "none",
  },
  fileLabel: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    padding: 32,
    border: "2px dashed #ddd",
    borderRadius: 8,
    cursor: "pointer",
    transition: "all 0.2s",
    color: "#666",
  },
  fileIcon: {
    fontSize: "2rem",
  },
  previewContainer: {
    position: "relative",
    borderRadius: 8,
    overflow: "hidden",
  },
  preview: {
    width: "100%",
    maxHeight: 300,
    objectFit: "contain",
    backgroundColor: "#f5f5f5",
  },
  previewRemove: {
    position: "absolute",
    top: 8,
    right: 8,
    backgroundColor: "rgba(0,0,0,0.7)",
    color: "#fff",
    border: "none",
    borderRadius: "50%",
    width: 32,
    height: 32,
    cursor: "pointer",
    fontSize: 16,
  },
  uploadButton: {
    padding: "14px 24px",
    backgroundColor: "#4a90e2",
    color: "#fff",
    border: "none",
    borderRadius: 8,
    fontSize: "1rem",
    fontWeight: 600,
    cursor: "pointer",
    transition: "background-color 0.2s",
  },
  uploadButtonDisabled: {
    backgroundColor: "#ccc",
    cursor: "not-allowed",
  },
  status: {
    padding: 12,
    borderRadius: 8,
    marginTop: 16,
    fontSize: "0.9rem",
  },
  statusError: {
    backgroundColor: "#fee",
    color: "#c00",
  },
  statusSuccess: {
    backgroundColor: "#efe",
    color: "#060",
  },
  statusLoading: {
    backgroundColor: "#eef",
    color: "#006",
  },
  documentsSection: {
    backgroundColor: "#fff",
    padding: 24,
    borderRadius: 12,
    boxShadow: "0 2px 8px rgba(0,0,0,0.08)",
  },
  documentsHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: "1.25rem",
    color: "#1a1a2e",
  },
  refreshButton: {
    padding: "8px 16px",
    backgroundColor: "#f5f5f5",
    border: "1px solid #ddd",
    borderRadius: 6,
    cursor: "pointer",
    fontSize: "0.9rem",
  },
  emptyState: {
    textAlign: "center",
    padding: 48,
    color: "#999",
  },
  emptyIcon: {
    fontSize: "3rem",
    display: "block",
    marginBottom: 16,
  },
  emptyHint: {
    fontSize: "0.9rem",
    marginTop: 8,
  },
  documentsList: {
    display: "flex",
    flexDirection: "column",
    gap: 16,
  },
  documentCard: {
    padding: 20,
    border: "1px solid #eee",
    borderRadius: 8,
    backgroundColor: "#fafafa",
  },
  docHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 12,
  },
  docTitle: {
    fontSize: "1.1rem",
    color: "#1a1a2e",
    margin: 0,
  },
  deleteButton: {
    background: "none",
    border: "none",
    cursor: "pointer",
    fontSize: "1rem",
    padding: 4,
  },
  docMeta: {
    display: "flex",
    flexWrap: "wrap",
    gap: 12,
    marginBottom: 12,
  },
  badge: {
    display: "inline-block",
    padding: "4px 10px",
    backgroundColor: "#e3f2fd",
    color: "#1565c0",
    borderRadius: 16,
    fontSize: "0.8rem",
    fontWeight: 600,
  },
  metaItem: {
    fontSize: "0.85rem",
    color: "#666",
  },
  docSummary: {
    fontSize: "0.9rem",
    color: "#444",
    marginBottom: 12,
  },
  expandButton: {
    background: "none",
    border: "none",
    color: "#4a90e2",
    cursor: "pointer",
    fontSize: "0.85rem",
    padding: "4px 0",
  },
  ocrDetails: {
    marginTop: 12,
    padding: 12,
    backgroundColor: "#f5f5f5",
    borderRadius: 6,
  },
  ocrSummary: {
    cursor: "pointer",
    color: "#666",
    marginBottom: 8,
  },
  ocrText: {
    fontSize: "0.8rem",
    whiteSpace: "pre-wrap",
    wordBreak: "break-word",
    fontFamily: "monospace",
    margin: 0,
  },
  uploadDate: {
    fontSize: "0.8rem",
    color: "#999",
    marginTop: 12,
  },
};

export default App;
