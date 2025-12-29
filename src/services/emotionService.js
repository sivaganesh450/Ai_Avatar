// src/services/emotionService.js

/**
 * Emotion Service - AI-powered emotion detection and management
 * Uses Ollama to intelligently choose avatar expressions based on context
 */

class EmotionService {
  constructor() {
    this.ollamaBaseUrl = process.env.REACT_APP_OLLAMA_BASE_URL || 'http://localhost:11434';
    this.model = process.env.REACT_APP_LLM_MODEL || 'llama3.2';
    this.conversationContext = [];
    this.currentEmotion = 'neutral';
    this.emotionHistory = [];
  }

  /**
   * Analyze user input and determine appropriate avatar reaction emotion
   */
  async analyzeUserInput(userMessage) {
    try {
      const response = await fetch(`${this.ollamaBaseUrl}/api/generate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: this.model,
          prompt: `You are an emotion analysis AI for an avatar. Analyze the user's message and determine what emotion the avatar should show in response.

User message: "${userMessage}"

Choose ONE emotion from: happy, sad, surprised, thinking, angry, worried, neutral

Consider:
- User's emotional state (are they happy, sad, frustrated, excited?)
- Type of message (question, statement, complaint, praise, joke)
- Appropriate empathetic response emotion

Respond with ONLY the emotion word, nothing else.`,
          stream: false
        })
      });

      if (!response.ok) {
        throw new Error('Emotion analysis failed');
      }

      const data = await response.json();
      const emotion = data.response.trim().toLowerCase();
      
      // Validate emotion
      const validEmotions = ['happy', 'sad', 'surprised', 'thinking', 'angry', 'worried', 'neutral'];
      if (validEmotions.includes(emotion)) {
        console.log('🎭 Emotion Agent: User input analyzed → Avatar should show:', emotion);
        this.currentEmotion = emotion;
        this.addToHistory('user_input', userMessage, emotion);
        return emotion;
      }
      
      return 'neutral';
    } catch (error) {
      console.error('Emotion analysis error:', error);
      return 'neutral';
    }
  }

  /**
   * Analyze AI response content and determine appropriate expression
   */
  async analyzeResponseEmotion(responseText) {
    try {
      const response = await fetch(`${this.ollamaBaseUrl}/api/generate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: this.model,
          prompt: `You are an emotion analysis AI for an avatar. Analyze the avatar's response and determine what facial expression it should show while speaking.

Avatar response: "${responseText}"

Choose ONE emotion from: happy, sad, surprised, thinking, angry, worried, neutral

Consider:
- The tone of the response (friendly, informative, empathetic, exciting)
- The content (good news, explanation, apology, concern, enthusiasm)
- Natural conversational emotions

Respond with ONLY the emotion word, nothing else.`,
          stream: true 
        })
      });

      if (!response.ok) {
        throw new Error('Response emotion analysis failed');
      }

      const data = await response.json();
      const emotion = data.response.trim().toLowerCase();
      
      // Validate emotion
      const validEmotions = ['happy', 'sad', 'surprised', 'thinking', 'angry', 'worried', 'neutral'];
      if (validEmotions.includes(emotion)) {
        console.log('🎭 Emotion Agent: Response analyzed → Avatar should express:', emotion);
        this.currentEmotion = emotion;
        this.addToHistory('response', responseText, emotion);
        return emotion;
      }
      
      return 'neutral';
    } catch (error) {
      console.error('Response emotion analysis error:', error);
      return 'neutral';
    }
  }

  /**
   * Analyze a text segment during speech for dynamic expression changes
   */
  async analyzeTextSegment(textSegment, previousEmotion) {
    try {
      // Only analyze if segment is substantial enough
      if (textSegment.length < 20) {
        return null; // No change
      }

      const response = await fetch(`${this.ollamaBaseUrl}/api/generate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: this.model,
          prompt: `You are an emotion analysis AI. Analyze this text segment and determine if the avatar's expression should change.

Current expression: ${previousEmotion}
Text segment: "${textSegment}"

Should the expression change? If yes, choose ONE from: happy, sad, surprised, thinking, angry, worried, neutral
If no significant emotion detected or it matches current emotion, respond with: no_change

Respond with ONLY the emotion word or "no_change", nothing else.`,
          stream: false,
          options: {
            temperature: 0.3, // Lower temperature for consistent emotion detection
            num_predict: 5    // Short response
          }
        })
      });

      if (!response.ok) {
        return null;
      }

      const data = await response.json();
      const result = data.response.trim().toLowerCase();
      
      if (result === 'no_change' || result === previousEmotion) {
        return null;
      }

      const validEmotions = ['happy', 'sad', 'surprised', 'thinking', 'angry', 'worried', 'neutral'];
      if (validEmotions.includes(result)) {
        console.log('🎭 Emotion Agent: Dynamic change detected →', result, 'from segment:', textSegment.substring(0, 30) + '...');
        return result;
      }
      
      return null;
    } catch (error) {
      console.error('Segment emotion analysis error:', error);
      return null;
    }
  }

  /**
   * Get emotion for complete conversation context
   */
  async analyzeConversationContext(userMessage, aiResponse) {
    try {
      const response = await fetch(`${this.ollamaBaseUrl}/api/generate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: this.model,
          prompt: `You are an emotion analysis AI for an avatar. Analyze the entire conversation context and determine the most appropriate expression.

User: "${userMessage}"
Avatar response: "${aiResponse}"

Consider the full context and choose the MOST appropriate emotion the avatar should show while responding.

Choose ONE emotion from: happy, sad, surprised, thinking, angry, worried, neutral

Respond with ONLY the emotion word, nothing else.`,
          stream: false,
          options: {
            temperature: 0.4
          }
        })
      });

      if (!response.ok) {
        throw new Error('Context emotion analysis failed');
      }

      const data = await response.json();
      const emotion = data.response.trim().toLowerCase();
      
      const validEmotions = ['happy', 'sad', 'surprised', 'thinking', 'angry', 'worried', 'neutral'];
      if (validEmotions.includes(emotion)) {
        console.log('🎭 Emotion Agent: Context analyzed → Final emotion:', emotion);
        this.currentEmotion = emotion;
        this.addToHistory('context', `${userMessage} | ${aiResponse}`, emotion);
        return emotion;
      }
      
      return 'neutral';
    } catch (error) {
      console.error('Context emotion analysis error:', error);
      return 'neutral';
    }
  }

  /**
   * Add to emotion history for tracking
   */
  addToHistory(type, content, emotion) {
    this.emotionHistory.push({
      type,
      content: content.substring(0, 100),
      emotion,
      timestamp: Date.now()
    });

    // Keep only last 20 entries
    if (this.emotionHistory.length > 20) {
      this.emotionHistory.shift();
    }
  }

  /**
   * Get current emotion
   */
  getCurrentEmotion() {
    return this.currentEmotion;
  }

  /**
   * Set emotion manually
   */
  setEmotion(emotion) {
    const validEmotions = ['happy', 'sad', 'surprised', 'thinking', 'angry', 'worried', 'neutral'];
    if (validEmotions.includes(emotion)) {
      this.currentEmotion = emotion;
      return true;
    }
    return false;
  }

  /**
   * Reset to neutral
   */
  reset() {
    this.currentEmotion = 'neutral';
  }

  /**
   * Get emotion history
   */
  getHistory() {
    return this.emotionHistory;
  }
}

// Export singleton instance
export default new EmotionService();
