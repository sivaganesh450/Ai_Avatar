// src/services/speechService.js

/**
 * Speech Service for Text-to-Speech functionality
 * Uses Web Speech API for browser-based TTS
 */

class SpeechService {
  constructor() {
    this.synthesis = window.speechSynthesis;
    this.currentUtterance = null;
    this.isSpeaking = false;
    this.voices = [];
    this.selectedVoice = null;
    this.currentAudio = null;

    // ElevenLabs configuration
    this.elevenLabsApiKey = process.env.REACT_APP_ELEVENLABS_API_KEY;
    this.useElevenLabs = process.env.REACT_APP_USE_ELEVENLABS === 'true';
    this.elevenLabsBaseUrl = 'https://api.elevenlabs.io/v1';
    
    // Voice configuration - using male voice with good multilingual support
    // Different male voices for better Telugu clarity
    this.elevenLabsVoices = {
      'adam': 'pNInz6obpgDQGcFmaJgB',      // Adam - Multilingual, deep male
      'antoni': 'ErXwobaYiN019PkySvjV',    // Antoni - Clear male voice
      'josh': 'TxGEqnHWrfWFTfGW9XjX',      // Josh - Strong male voice
      'arnold': 'VR6AewLTigWG4xSOukaG'     // Arnold - Crisp male voice
    };
    
    // Use Antoni for clearer Telugu pronunciation with male voice
    this.elevenLabsVoiceId = this.elevenLabsVoices.antoni;
    
    console.log('🎤 ElevenLabs enabled:', this.useElevenLabs);
    console.log('👨 Using male voice optimized for Indian languages');

    // Load voices when available
    this.loadVoices();
    if (this.synthesis.onvoiceschanged !== undefined) {
      this.synthesis.onvoiceschanged = () => this.loadVoices();
    }
  }

  /**
   * Load available voices
   */
  loadVoices() {
    this.voices = this.synthesis.getVoices();
    
    if (this.voices.length === 0) {
      console.warn('No voices loaded yet, will retry...');
      return;
    }
    
    // Try to select a male English voice
    this.selectedVoice = this.voices.find(voice => 
      voice.lang.startsWith('en') && (
        voice.name.toLowerCase().includes('male') ||
        voice.name.includes('David') ||
        voice.name.includes('Mark') ||
        voice.name.includes('Google UK English Male')
      )
    ) || this.voices.find(voice => 
      voice.lang.startsWith('en') && !voice.name.toLowerCase().includes('female')
    ) || this.voices.find(voice => 
      voice.lang.startsWith('en')
    ) || this.voices[0];

    console.log('✅ Available voices:', this.voices.length);
    console.log('✅ Selected voice:', this.selectedVoice?.name, '- Lang:', this.selectedVoice?.lang);
    
    // Log all available languages for debugging
    const availableLangs = [...new Set(this.voices.map(v => v.lang))].sort();
    console.log('📋 Available languages:', availableLangs.join(', '));
  }

  /**
   * Speak using ElevenLabs API
   */
  async speakWithElevenLabs(text, language, onStart, onEnd, onWord) {
    try {
      console.log('🎙️ Using ElevenLabs TTS for:', language);
      console.log('📝 Text to speak:', text.substring(0, 50) + '...');
      
      // Language-specific optimizations
      const isIndianLanguage = ['te', 'hi', 'ta', 'bn', 'mr', 'gu', 'kn', 'ml', 'pa'].includes(language);
      
      const response = await fetch(
        `${this.elevenLabsBaseUrl}/text-to-speech/${this.elevenLabsVoiceId}/stream`,
        {
          method: 'POST',
          headers: {
            'Accept': 'audio/mpeg',
            'Content-Type': 'application/json',
            'xi-api-key': this.elevenLabsApiKey
          },
          body: JSON.stringify({
            text: text,
            model_id: 'eleven_multilingual_v2',
            voice_settings: {
              stability: isIndianLanguage ? 0.6 : 0.6,              // Balanced stability
              similarity_boost: isIndianLanguage ? 0.8 : 0.8,      // Good pronunciation
              style: 0.3,                                           // Moderate style for natural speech
              use_speaker_boost: true,                              // Quality enhancement
              optimize_streaming_latency: 0.1                         // Faster delivery (10% speed increase)
            }
          })
        }
      );

      if (!response.ok) {
        throw new Error(`ElevenLabs API error: ${response.status}`);
      }

      const audioBlob = await response.blob();
      const audioUrl = URL.createObjectURL(audioBlob);
      
      this.currentAudio = new Audio(audioUrl);
      
      this.currentAudio.onloadedmetadata = () => {
        console.log('🎵 Audio loaded, duration:', this.currentAudio.duration);
      };

      this.currentAudio.onplay = () => {
        this.isSpeaking = true;
        console.log('🗣️ ElevenLabs speech started - triggering lip sync');
        if (onStart) onStart();
        
        // Start word-based lip sync AFTER audio actually starts playing
        if (onWord) {
          const words = text.split(' ');
          const duration = this.currentAudio.duration || 3;
          const wordInterval = (duration * 1000) / words.length;
          
          let wordIndex = 0;
          const wordTimer = setInterval(() => {
            if (wordIndex < words.length && this.isSpeaking) {
              onWord({ name: 'word' }, words[wordIndex]);
              wordIndex++;
            } else {
              clearInterval(wordTimer);
            }
          }, wordInterval);
          
          // Store timer to clear on stop
          this.currentAudio.wordTimer = wordTimer;
        }
      };

      this.currentAudio.onended = () => {
        this.isSpeaking = false;
        console.log('✅ ElevenLabs speech ended');
        if (this.currentAudio.wordTimer) {
          clearInterval(this.currentAudio.wordTimer);
        }
        URL.revokeObjectURL(audioUrl);
        if (onEnd) onEnd();
      };

      this.currentAudio.onerror = (error) => {
        this.isSpeaking = false;
        console.error('❌ Audio playback error:', error);
        if (this.currentAudio.wordTimer) {
          clearInterval(this.currentAudio.wordTimer);
        }
        URL.revokeObjectURL(audioUrl);
        if (onEnd) onEnd();
      };

      await this.currentAudio.play();
      
    } catch (error) {
      console.error('❌ ElevenLabs error:', error);
      throw error;
    }
  }

  /**
   * Speak the given text
   * @param {string} text - Text to speak
   * @param {function} onStart - Callback when speech starts
   * @param {function} onEnd - Callback when speech ends
   * @param {function} onWord - Callback for word boundaries (for lip-sync)
   * @param {function} onPhoneme - Callback for phoneme-level lip sync (optional)
   * @param {string} language - Language code (e.g., 'en', 'te', 'hi')
   */
  async speak(text, onStart, onEnd, onWord, onPhoneme, language = 'en') {
    // Use ElevenLabs for non-English languages if enabled
    const shouldUseElevenLabs = this.useElevenLabs && 
                                 this.elevenLabsApiKey && 
                                 language !== 'en';

    if (shouldUseElevenLabs) {
      try {
        await this.speakWithElevenLabs(text, language, onStart, onEnd, onWord);
        return;
      } catch (error) {
        console.warn('⚠️ ElevenLabs failed, falling back to Web Speech API');
      }
    }

    // Fallback to Web Speech API
    return this.speakWithWebAPI(text, onStart, onEnd, onWord, onPhoneme, language);
  }

  /**
   * Speak using Web Speech API (original implementation)
   */
  speakWithWebAPI(text, onStart, onEnd, onWord, onPhoneme, language = 'en') {
    return new Promise((resolve, reject) => {
      // Stop any ongoing speech
      this.stop();

      if (!text || text.trim() === '') {
        console.error('❌ No text provided for speech');
        reject(new Error('No text provided'));
        return;
      }

      // Check if speech synthesis is available
      if (!this.synthesis) {
        console.error('❌ Speech synthesis not supported');
        reject(new Error('Speech synthesis not supported'));
        return;
      }

      // Ensure voices are loaded
      if (this.voices.length === 0) {
        console.log('⏳ Loading voices...');
        this.loadVoices();
      }

      this.currentUtterance = new SpeechSynthesisUtterance(text);
      
      // Map language codes to speech synthesis language codes
      const langMap = {
        'en': 'en-US',
        'te': 'te-IN',  // Telugu
        'hi': 'hi-IN',  // Hindi
        'ta': 'ta-IN',  // Tamil
        'bn': 'bn-IN',  // Bengali
        'mr': 'mr-IN',  // Marathi
        'gu': 'gu-IN',  // Gujarati
        'kn': 'kn-IN',  // Kannada
        'ml': 'ml-IN',  // Malayalam
        'pa': 'pa-IN',  // Punjabi
        'ur': 'ur-IN'   // Urdu
      };
      
      const speechLang = langMap[language] || language;
      console.log('🌐 Setting speech language to:', speechLang);
      
      // Try to find a voice for the target language
      const languageVoice = this.voices.find(voice => voice.lang.startsWith(language) || voice.lang === speechLang);
      
      if (languageVoice) {
        this.currentUtterance.voice = languageVoice;
        console.log('🎤 Using language-specific voice:', languageVoice.name, '-', languageVoice.lang);
      } else if (this.selectedVoice) {
        this.currentUtterance.voice = this.selectedVoice;
        console.log('🎤 Using default voice:', this.selectedVoice.name, '(⚠️ No', speechLang, 'voice found)');
      } else {
        console.warn('⚠️ No voice selected, using browser default');
      }
      
      // Set language explicitly
      this.currentUtterance.lang = speechLang;

      // Configure speech parameters for natural speech (faster for Indian languages)
      const isIndianLang = ['te', 'hi', 'ta', 'bn', 'mr', 'gu', 'kn', 'ml', 'pa'].includes(language);
      this.currentUtterance.rate = isIndianLang ? 1.21 : 0.9;    // 10% faster for Indian languages
      this.currentUtterance.pitch = 0.8;                          // Pitch for male voice
      this.currentUtterance.volume = 1.0;                         // Full volume
      console.log('⚡ Speech rate:', this.currentUtterance.rate, 'for language:', language);
      this.currentUtterance.lang = 'en-US'; // Language

      // Event handlers
      this.currentUtterance.onstart = () => {
        this.isSpeaking = true;
        console.log('🗣️ Speech started:', text.substring(0, 50) + '...');
        if (onStart) onStart();
      };

      this.currentUtterance.onend = () => {
        this.isSpeaking = false;
        console.log('✅ Speech ended');
        if (onEnd) onEnd();
        resolve();
      };

      // Word boundary event for lip-sync timing
      this.currentUtterance.onboundary = (event) => {
        if (event.name === 'word') {
          const word = text.substr(event.charIndex, event.charLength || 5);
          console.log('Word boundary:', word, 'at', event.charIndex);
          if (onWord) onWord(event, word);
          if (onPhoneme) {
            // Analyze word for phoneme-based mouth shapes
            const mouthShape = this.getPhonemeFromWord(word);
            onPhoneme(mouthShape, word);
          }
        }
      };

      this.currentUtterance.onerror = (event) => {
        this.isSpeaking = false;
        console.error('Speech error:', event);
        if (onEnd) onEnd();
        reject(event);
      };

      // Start speaking
      console.log('🚀 Starting speech synthesis for:', text.substring(0, 100) + '...');
      console.log('📊 Speech params - Rate:', this.currentUtterance.rate, 'Pitch:', this.currentUtterance.pitch);
      this.synthesis.speak(this.currentUtterance);
      console.log('✅ Speech queued successfully');
    });
  }

  /**
   * Stop current speech
   */
  stop() {
    // Stop ElevenLabs audio
    if (this.currentAudio) {
      this.currentAudio.pause();
      this.currentAudio.currentTime = 0;
      this.currentAudio = null;
    }
    
    // Stop Web Speech API
    if (this.synthesis.speaking) {
      this.synthesis.cancel();
      this.isSpeaking = false;
    }
  }

  /**
   * Pause current speech
   */
  pause() {
    if (this.synthesis.speaking && !this.synthesis.paused) {
      this.synthesis.pause();
    }
  }

  /**
   * Resume paused speech
   */
  resume() {
    if (this.synthesis.paused) {
      this.synthesis.resume();
    }
  }

  /**
   * Check if currently speaking
   */
  getSpeakingStatus() {
    return this.isSpeaking;
  }

  /**
   * Get available voices
   */
  getVoices() {
    return this.voices;
  }

  /**
   * Set voice by name
   */
  setVoice(voiceName) {
    const voice = this.voices.find(v => v.name === voiceName);
    if (voice) {
      this.selectedVoice = voice;
      console.log('Voice changed to:', voiceName);
      return true;
    }
    return false;
  }

  /**
   * Set voice by language
   */
  setVoiceByLanguage(lang) {
    const voice = this.voices.find(v => v.lang.startsWith(lang));
    if (voice) {
      this.selectedVoice = voice;
      console.log('Voice changed to:', voice.name);
      return true;
    }
    return false;
  }

  /**
   * Analyze word to determine phoneme-based mouth shape
   */
  getPhonemeFromWord(word) {
    const lowerWord = word.toLowerCase().replace(/[^a-z]/g, '');
    
    // Vowel sounds (open mouth)
    if (/[aeiou]/.test(lowerWord)) {
      if (/[ao]/.test(lowerWord)) return { shape: 'open', intensity: 0.7 }; // A, O sounds
      if (/[ei]/.test(lowerWord)) return { shape: 'wide', intensity: 0.5 }; // E, I sounds
      if (/[u]/.test(lowerWord)) return { shape: 'rounded', intensity: 0.6 }; // U sounds
    }
    
    // Consonant sounds (various mouth positions)
    if (/^[pbm]/.test(lowerWord)) return { shape: 'closed', intensity: 0.2 }; // P, B, M (lips together)
    if (/^[fv]/.test(lowerWord)) return { shape: 'teeth', intensity: 0.4 }; // F, V (teeth on lip)
    if (/^[td]/.test(lowerWord)) return { shape: 'narrow', intensity: 0.3 }; // T, D (tongue)
    if (/^[sz]/.test(lowerWord)) return { shape: 'narrow', intensity: 0.3 }; // S, Z (hissing)
    
    // Default to slight open
    return { shape: 'neutral', intensity: 0.3 };
  }

  /**
   * Get mouth intensity value based on text content
   */
  getMouthIntensityForText(text) {
    const vowelCount = (text.match(/[aeiou]/gi) || []).length;
    const totalChars = text.length;
    const vowelRatio = vowelCount / Math.max(totalChars, 1);
    
    // More vowels = more open mouth
    return Math.min(0.3 + (vowelRatio * 0.5), 0.8);
  }
}

// Export singleton instance
export default new SpeechService();