// src/services/aiService.js

/**
 * AI Service for handling chat responses using Ollama
 * Uses llama3.2 for question answering and document understanding
 */

class AIService {
  constructor() {
    this.ollamaBaseUrl = process.env.REACT_APP_OLLAMA_BASE_URL || 'http://localhost:11434';
    this.model = process.env.REACT_APP_LLM_MODEL || 'llama3.2';
    this.conversationHistory = [];
    this.documentService = null; // Will be set by App.js
    this.hasDocument = false;
  }

  /**
   * Set document service reference for RAG
   */
  setDocumentService(docService) {
    this.documentService = docService;
  }

  /**
   * Set document context flag
   */
  setDocumentContext(hasDoc) {
    this.hasDocument = hasDoc;
    if (!hasDoc) {
      this.documentService?.clearDocument();
    }
  }

  /**
   * Clear document context
   */
  clearDocumentContext() {
    this.hasDocument = false;
    this.documentService?.clearDocument();
  }

  /**
   * Get response from Ollama using llama3.2 with sentiment analysis and document context
   * @param {string} userMessage - The user's message
   * @param {function} onChunk - Optional callback for streaming chunks
   */
  async getOllamaResponse(userMessage, onChunk = null) {
    this.conversationHistory.push({
      role: 'user',
      content: userMessage
    });

    try {
      // Build base system prompt with emotion intelligence
      let systemPrompt = `You are a friendly and helpful AI avatar assistant with emotional intelligence. 

IMPORTANT: You must analyze sentiment and choose appropriate facial expressions.

For EVERY response, you must:
1. Analyze the sentiment of the user's input (positive, negative, neutral, curious, concerned, excited, etc.)
2. Analyze the sentiment of your own response
3. Choose the most appropriate facial expression from: happy, sad, surprised, thinking, angry, worried, neutral

Format your response as:
[EXPRESSION: expression_name]
Your conversational response here (2-3 sentences max unless asked for more detail).

Examples:
- If user asks a question → [EXPRESSION: thinking] then your answer
- If user shares good news → [EXPRESSION: happy] then your enthusiastic response
- If user shares problem → [EXPRESSION: worried] then your empathetic response
- If user shares surprising info → [EXPRESSION: surprised] then your amazed response
- Default for neutral conversation → [EXPRESSION: neutral] then your response

ALWAYS include the [EXPRESSION: ...] tag at the start of your response.`;
      
      // If we have a document, retrieve relevant context based on the query
      if (this.hasDocument && this.documentService) {
        console.log('📚 Retrieving relevant document context for query:', userMessage);
        const relevantContext = this.documentService.getDocumentContext(userMessage);
        
        if (relevantContext && relevantContext.length > 0) {
          console.log(`✅ Using ${relevantContext.length} characters of relevant context`);
          
          systemPrompt += `\n\n=== DOCUMENT CONTEXT ===
You have been provided with a document. The user is asking questions about it.

IMPORTANT INSTRUCTIONS FOR DOCUMENT QUESTIONS:
1. READ the document context carefully
2. Find the EXACT information that answers the user's question
3. Quote or paraphrase directly from the document
4. If the information is NOT in the document, clearly say "I don't see that information in the document"
5. Be specific and cite the relevant part of the document
6. Keep your answer focused on what the document says

=== RELEVANT DOCUMENT CONTENT ===
${relevantContext}

=== END DOCUMENT CONTEXT ===

Now answer the user's question ONLY based on the above document content. Be accurate and specific.`;
        } else {
          console.log('⚠️ No relevant chunks found, using general document mention');
          systemPrompt += `\n\nNote: A document has been uploaded but no relevant sections were found for this specific query.`;
        }
      }

      const response = await fetch(`${this.ollamaBaseUrl}/api/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: this.model,
          messages: [
            {
              role: 'system',
              content: systemPrompt
            },
            ...this.conversationHistory
          ],
          stream: true
        })
      });

      if (!response.ok) {
        throw new Error(`Ollama API error: ${response.status} - ${response.statusText}`);
      }

      // Handle streaming response
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let fullResponse = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value);
        const lines = chunk.split('\n').filter(line => line.trim());

        for (const line of lines) {
          try {
            const data = JSON.parse(line);
            if (data.message?.content) {
              fullResponse += data.message.content;
              // Call streaming callback if provided
              if (onChunk) {
                onChunk(data.message.content);
              }
            }
          } catch (e) {
            // Skip invalid JSON lines
          }
        }
      }

      // Parse expression from response
      const expressionMatch = fullResponse.match(/\[EXPRESSION:\s*(\w+)\]/i);
      let expression = 'neutral';
      let aiMessage = fullResponse;

      if (expressionMatch) {
        expression = expressionMatch[1].toLowerCase();
        // Remove the expression tag from the message
        aiMessage = fullResponse.replace(/\[EXPRESSION:\s*\w+\]\s*/i, '').trim();
        console.log('🎭 AI Agent chose expression:', expression);
      } else {
        console.warn('⚠️ AI did not provide expression tag, using neutral');
      }

      // Validate expression is one we support
      const validExpressions = ['happy', 'sad', 'surprised', 'thinking', 'angry', 'worried', 'neutral'];
      if (!validExpressions.includes(expression)) {
        console.warn(`Invalid expression "${expression}", defaulting to neutral`);
        expression = 'neutral';
      }

      this.conversationHistory.push({
        role: 'assistant',
        content: aiMessage
      });

      // Return both message and expression
      return {
        message: aiMessage,
        expression: expression,
        sentiment: this.analyzeSentiment(aiMessage)
      };
    } catch (error) {
      console.error('Ollama API Error:', error);
      throw error;
    }
  }

  /**
   * Analyze sentiment of text (backup method)
   */
  analyzeSentiment(text) {
    const lowerText = text.toLowerCase();
    
    // Positive indicators
    const positiveWords = ['happy', 'great', 'excellent', 'wonderful', 'love', 'amazing', 'fantastic', 'good', 'yes', 'sure', 'absolutely'];
    const negativeWords = ['sad', 'bad', 'terrible', 'awful', 'hate', 'no', 'never', 'problem', 'issue', 'error', 'wrong'];
    const questionWords = ['what', 'why', 'how', 'when', 'where', 'who', 'which', '?'];
    
    const hasPositive = positiveWords.some(word => lowerText.includes(word));
    const hasNegative = negativeWords.some(word => lowerText.includes(word));
    const hasQuestion = questionWords.some(word => lowerText.includes(word));
    
    if (hasQuestion) return 'curious';
    if (hasPositive && !hasNegative) return 'positive';
    if (hasNegative && !hasPositive) return 'negative';
    return 'neutral';
  }

  /**
   * Get mock AI response (for testing without API key)
   */
  async getMockResponse(userMessage) {
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 1000));

    const responses = {
      greetings: [
        "Hello! It's great to meet you! How can I help you today?",
        "Hi there! I'm here to assist you. What would you like to talk about?",
        "Hey! Nice to see you! What's on your mind?"
      ],
      questions: [
        "That's an interesting question! Let me think about that for a moment.",
        "Great question! I'd be happy to help you understand that better.",
        "I appreciate you asking! Here's what I think..."
      ],
      general: [
        "I understand what you're saying. That's a thoughtful perspective!",
        "Thanks for sharing that with me. It's interesting to hear your thoughts.",
        "I see! That makes sense. Would you like to explore this topic more?"
      ],
      farewell: [
        "It was wonderful talking with you! Feel free to come back anytime!",
        "Thanks for the chat! Have a great day!",
        "Goodbye! Looking forward to our next conversation!"
      ]
    };

    const lowerMessage = userMessage.toLowerCase();

    // Simple intent detection
    if (lowerMessage.match(/\b(hi|hello|hey|greetings)\b/)) {
      return this.getRandomResponse(responses.greetings);
    } else if (lowerMessage.match(/\b(bye|goodbye|see you|farewell)\b/)) {
      return this.getRandomResponse(responses.farewell);
    } else if (lowerMessage.includes('?')) {
      return this.getRandomResponse(responses.questions);
    } else {
      return this.getRandomResponse(responses.general);
    }
  }

  /**
   * Main method to get AI response
   * Uses Ollama with llama3.2 and returns expression metadata
   * @param {string} userMessage - The user's message
   * @param {function} onChunk - Optional callback for streaming chunks
   */
  async getResponse(userMessage, onChunk = null) {
    try {
      return await this.getOllamaResponse(userMessage, onChunk);
    } catch (error) {
      console.error('Error getting AI response:', error);
      // Fallback to mock response on error
      const mockMessage = await this.getMockResponse(userMessage);
      return {
        message: mockMessage,
        expression: 'neutral',
        sentiment: this.analyzeSentiment(mockMessage)
      };
    }
  }

  /**
   * Get random response from array
   */
  getRandomResponse(responses) {
    return responses[Math.floor(Math.random() * responses.length)];
  }

  /**
   * Clear conversation history
   */
  clearHistory() {
    this.conversationHistory = [];
  }

  /**
   * Get conversation history
   */
  getHistory() {
    return this.conversationHistory;
  }
}

// Export singleton instance
export default new AIService();