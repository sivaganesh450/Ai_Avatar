// src/services/translationService.js

/**
 * Translation Service using Ollama's transindic3 model
 * Translates text between multiple Indian languages
 */

class TranslationService {
  constructor() {
    this.ollamaBaseUrl = process.env.REACT_APP_OLLAMA_BASE_URL || 'http://localhost:11434';
    this.model = process.env.REACT_APP_TRANSLATION_MODEL || 'llama3.2';
    this.supportedLanguages = {
      'en': 'English',
      'hi': 'Hindi (हिंदी)',
      'ta': 'Tamil (தமிழ்)',
      'te': 'Telugu (తెలుగు)',
      'bn': 'Bengali (বাংলা)',
      'mr': 'Marathi (मराठी)',
      'gu': 'Gujarati (ગુજરાતી)',
      'kn': 'Kannada (ಕನ್ನಡ)',
      'ml': 'Malayalam (മലയാളം)',
      'pa': 'Punjabi (ਪੰਜਾਬੀ)',
      'or': 'Odia (ଓଡ଼ିଆ)',
      'as': 'Assamese (অসমীয়া)',
      'ur': 'Urdu (اردو)',
      'sa': 'Sanskrit (संस्कृतम्)'
    };
  }

  /**
   * Translate text to target language using llama3.2
   * @param {string} text - Text to translate
   * @param {string} targetLanguage - Target language code
   * @param {string} sourceLanguage - Source language code
   * @param {function} onChunk - Optional callback for streaming chunks
   */
  async translate(text, targetLanguage = 'en', sourceLanguage = 'en', onChunk = null) {
    try {
      console.log(`Translating from ${sourceLanguage} to ${targetLanguage}:`, text);

      // If source and target are the same, return original text
      if (sourceLanguage === targetLanguage) {
        return text;
      }

      const targetLangName = this.supportedLanguages[targetLanguage] || targetLanguage;
      const sourceLangName = this.supportedLanguages[sourceLanguage] || sourceLanguage;

      // Enhanced prompt for better Telugu output
      let prompt = `Translate the following text from ${sourceLangName} to ${targetLangName}.`;
      
      if (targetLanguage === 'te') {
        prompt += ` Use clear, simple Telugu words that are commonly spoken. Use native Telugu words rather than Sanskritized words when possible for better pronunciation. Write in proper Telugu script.`;
      }
      
      prompt += ` Provide ONLY the translation, without any explanations or additional text:\n\n${text}`;

      const response = await fetch(`${this.ollamaBaseUrl}/api/generate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: this.model,
          prompt: prompt,
          stream: true,
          options: {
            temperature: 0.3  // Lower temperature for more accurate translation
          }
        })
      });

      if (!response.ok) {
        throw new Error(`Translation API error: ${response.status}`);
      }

      // Handle streaming response
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let translatedText = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value);
        const lines = chunk.split('\n').filter(line => line.trim());

        for (const line of lines) {
          try {
            const data = JSON.parse(line);
            if (data.response) {
              translatedText += data.response;
              // Call streaming callback if provided
              if (onChunk) {
                onChunk(data.response);
              }
            }
          } catch (e) {
            // Skip invalid JSON lines
          }
        }
      }

      translatedText = translatedText.trim();
      console.log('Translation result:', translatedText);
      return translatedText;
    } catch (error) {
      console.error('Translation Error:', error);
      // Fallback: return original text if translation fails
      console.warn('Translation failed, returning original text');
      return text;
    }
  }

  /**
   * Detect language of text (simple heuristic)
   */
  detectLanguage(text) {
    // Simple detection based on Unicode ranges
    const devanagariRange = /[\u0900-\u097F]/;
    const tamilRange = /[\u0B80-\u0BFF]/;
    const teluguRange = /[\u0C00-\u0C7F]/;
    const bengaliRange = /[\u0980-\u09FF]/;
    const kannadaRange = /[\u0C80-\u0CFF]/;
    const malayalamRange = /[\u0D00-\u0D7F]/;

    if (devanagariRange.test(text)) return 'hi';
    if (tamilRange.test(text)) return 'ta';
    if (teluguRange.test(text)) return 'te';
    if (bengaliRange.test(text)) return 'bn';
    if (kannadaRange.test(text)) return 'kn';
    if (malayalamRange.test(text)) return 'ml';
    
    return 'en'; // Default to English
  }

  /**
   * Get supported languages list
   */
  getSupportedLanguages() {
    return this.supportedLanguages;
  }

  /**
   * Translate and speak (integrated with speech service)
   */
  async translateForSpeech(text, targetLanguage) {
    const translatedText = await this.translate(text, targetLanguage, 'en');
    return translatedText;
  }
}

// Export singleton instance
const translationService = new TranslationService();
export default translationService;
