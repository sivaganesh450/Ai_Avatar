// src/services/documentService.js
import * as pdfjsLib from 'pdfjs-dist';

// Configure PDF.js worker - use local worker file
pdfjsLib.GlobalWorkerOptions.workerSrc = `${process.env.PUBLIC_URL}/pdf.worker.min.js`;

/**
 * Document Processing Service
 * Handles file uploads and text extraction from various file formats
 */

class DocumentService {
  constructor() {
    this.supportedFormats = ['.txt', '.pdf', '.doc', '.docx'];
    this.maxFileSize = 10 * 1024 * 1024; // 10MB
    this.documentChunks = []; // Store chunks for semantic search
    this.fullDocumentText = ''; // Store full text
  }

  /**
   * Extract text from uploaded file
   */
  async extractText(file) {
    const fileExtension = file.name.substring(file.name.lastIndexOf('.')).toLowerCase();

    if (!this.supportedFormats.includes(fileExtension)) {
      throw new Error(`Unsupported file format: ${fileExtension}. Supported formats: ${this.supportedFormats.join(', ')}`);
    }

    if (file.size > this.maxFileSize) {
      throw new Error(`File too large. Maximum size: ${this.maxFileSize / (1024 * 1024)}MB`);
    }

    try {
      switch (fileExtension) {
        case '.txt':
          return await this.extractTextFromTxt(file);
        case '.pdf':
          return await this.extractTextFromPdf(file);
        case '.doc':
        case '.docx':
          return await this.extractTextFromDoc(file);
        default:
          throw new Error('Unsupported file type');
      }
    } catch (error) {
      console.error('Error extracting text from file:', error);
      throw error;
    }
  }

  /**
   * Extract text from .txt file
   */
  async extractTextFromTxt(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      
      reader.onload = (e) => {
        resolve(e.target.result);
      };
      
      reader.onerror = () => {
        reject(new Error('Failed to read file'));
      };
      
      reader.readAsText(file);
    });
  }

  /**
   * Extract text from PDF file using PDF.js
   */
  async extractTextFromPdf(file) {
    try {
      console.log('📄 Starting PDF text extraction...');
      
      // Read file as array buffer
      const arrayBuffer = await file.arrayBuffer();
      
      // Load PDF document
      const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
      const pdf = await loadingTask.promise;
      
      console.log(`📖 PDF loaded: ${pdf.numPages} pages`);
      
      let fullText = '';
      
      // Extract text from each page
      for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
        const page = await pdf.getPage(pageNum);
        const textContent = await page.getTextContent();
        
        // Combine text items
        const pageText = textContent.items
          .map(item => item.str)
          .join(' ');
        
        fullText += `\n\n=== Page ${pageNum} ===\n${pageText}`;
        console.log(`✅ Extracted page ${pageNum}/${pdf.numPages}`);
      }
      
      console.log(`📝 Total text extracted: ${fullText.length} characters`);
      return fullText.trim();
      
    } catch (error) {
      console.error('PDF extraction error:', error);
      throw new Error(`Failed to extract text from PDF: ${error.message}`);
    }
  }

  /**
   * Extract text from DOC/DOCX file
   * Note: This is a placeholder. For production, use mammoth.js or similar
   */
  async extractTextFromDoc(file) {
    throw new Error('DOC/DOCX parsing requires additional library. Please upload a .txt file for now.');
  }

  /**
   * Validate file before upload
   */
  validateFile(file) {
    const errors = [];

    if (!file) {
      errors.push('No file selected');
      return { valid: false, errors };
    }

    const fileExtension = file.name.substring(file.name.lastIndexOf('.')).toLowerCase();

    if (!this.supportedFormats.includes(fileExtension)) {
      errors.push(`Unsupported file format: ${fileExtension}`);
    }

    if (file.size > this.maxFileSize) {
      errors.push(`File too large. Maximum size: ${this.maxFileSize / (1024 * 1024)}MB`);
    }

    return {
      valid: errors.length === 0,
      errors
    };
  }

  /**
   * Get supported file formats
   */
  getSupportedFormats() {
    return this.supportedFormats;
  }

  /**
   * Chunk large documents with overlap for better context retention
   */
  chunkDocument(text, maxChunkSize = 3000, overlapSize = 200) {
    const chunks = [];
    
    // Split by paragraphs first (better semantic boundaries)
    const paragraphs = text.split(/\n\n+/);
    
    let currentChunk = '';
    let previousChunk = '';
    
    for (const paragraph of paragraphs) {
      const trimmedParagraph = paragraph.trim();
      if (!trimmedParagraph) continue;
      
      // If adding this paragraph exceeds size, save current chunk
      if (currentChunk.length + trimmedParagraph.length > maxChunkSize) {
        if (currentChunk) {
          chunks.push(currentChunk.trim());
          // Keep last part for overlap
          previousChunk = currentChunk.slice(-overlapSize);
          currentChunk = previousChunk + ' ' + trimmedParagraph;
        } else {
          currentChunk = trimmedParagraph;
        }
      } else {
        currentChunk += (currentChunk ? '\n\n' : '') + trimmedParagraph;
      }
    }
    
    if (currentChunk) {
      chunks.push(currentChunk.trim());
    }
    
    // Add chunk metadata
    return chunks.map((chunk, index) => ({
      text: chunk,
      index: index,
      length: chunk.length
    }));
  }

  /**
   * Store document with chunks for efficient retrieval
   */
  storeDocument(text) {
    this.fullDocumentText = text;
    this.documentChunks = this.chunkDocument(text);
    console.log(`📚 Document stored: ${this.documentChunks.length} chunks`);
    return {
      chunks: this.documentChunks.length,
      totalLength: text.length
    };
  }

  /**
   * Find most relevant chunks for a query (simple keyword matching)
   */
  findRelevantChunks(query, topK = 3) {
    if (this.documentChunks.length === 0) {
      return [];
    }

    // Simple keyword-based relevance scoring
    const queryWords = query.toLowerCase().split(/\s+/).filter(w => w.length > 3);
    
    const scoredChunks = this.documentChunks.map(chunk => {
      const chunkLower = chunk.text.toLowerCase();
      let score = 0;
      
      // Count keyword matches
      for (const word of queryWords) {
        const matches = (chunkLower.match(new RegExp(word, 'g')) || []).length;
        score += matches;
      }
      
      return { ...chunk, score };
    });

    // Sort by score and return top K
    return scoredChunks
      .filter(chunk => chunk.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, topK)
      .map(chunk => chunk.text);
  }

  /**
   * Get full document or relevant chunks
   */
  getDocumentContext(query = null) {
    if (query) {
      const relevantChunks = this.findRelevantChunks(query);
      if (relevantChunks.length > 0) {
        console.log(`🎯 Found ${relevantChunks.length} relevant chunks for query`);
        return relevantChunks.join('\n\n---\n\n');
      }
    }
    
    // If no query or no relevant chunks, return full text (or first few chunks if too large)
    if (this.fullDocumentText.length > 12000) {
      console.log('📖 Document too large, using first 3 chunks');
      return this.documentChunks.slice(0, 3).map(c => c.text).join('\n\n---\n\n');
    }
    
    return this.fullDocumentText;
  }

  /**
   * Clear stored document
   */
  clearDocument() {
    this.fullDocumentText = '';
    this.documentChunks = [];
  }

  /**
   * Summarize document (useful for very large docs)
   */
  async summarizeDocument(text) {
    // This could call the LLM to create a summary
    // For now, just truncate to first 5000 characters
    if (text.length > 5000) {
      return text.substring(0, 5000) + '\n\n[Document truncated for brevity]';
    }
    return text;
  }
}

// Export singleton instance
const documentService = new DocumentService();
export default documentService;
