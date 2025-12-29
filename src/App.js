import React, { useState, useRef, useEffect } from 'react';
import { Canvas } from '@react-three/fiber';
import ChatInterface from './components/ChatInterface';
import VoiceControl from './components/VoiceControl';
import AnimationController from './components/AnimationController';
import FileUpload from './components/FileUpload';
import LanguageSelector from './components/LanguageSelector';
import LipSyncAvatar from './LipSyncAvatar';
import aiService from './services/aiService';
import speechService from './services/speechService';
import translationService from './services/translationService';
import documentService from './services/documentService';
import emotionService from './services/emotionService';
import './App.css';

function App() {
  // Initialize AI service with document service reference
  useEffect(() => {
    aiService.setDocumentService(documentService);
  }, []);
  const [messages, setMessages] = useState([
    {
      role: 'avatar',
      content: 'Hello! I\'m your interactive avatar. How can I help you today?',
      timestamp: new Date()
    }
  ]);
  const [isAvatarSpeaking, setIsAvatarSpeaking] = useState(false);
  const [currentAnimation, setCurrentAnimation] = useState('idle');
  const [mouthValue, setMouthValue] = useState(0);
  const [currentExpression, setCurrentExpression] = useState('neutral');
  const [currentGesture, setCurrentGesture] = useState('none');
  const [currentLanguage, setCurrentLanguage] = useState('en');
  const [currentView, setCurrentView] = useState('home'); // 'home' or 'curriculum'
  const [currentPdf, setCurrentPdf] = useState(null);
  const [syllabusContent, setSyllabusContent] = useState(null);
  const [selectedClass, setSelectedClass] = useState(null);
  
  const audioRef = useRef(null);

  /**
   * Handle sending messages (from chat or voice)
   */
  const handleSendMessage = async (userMessage) => {
    console.log('User message:', userMessage);
    
    // Add user message to chat
    const userMsg = {
      role: 'user',
      content: userMessage,
      timestamp: new Date()
    };
    setMessages(prev => [...prev, userMsg]);

    try {
      // Use emotion agent to analyze user input and set initial expression
      console.log('🧠 Emotion Agent: Analyzing user input...');
      const userEmotion = await emotionService.analyzeUserInput(userMessage);
      setCurrentExpression(userEmotion);
      setCurrentAnimation('idle');
      setCurrentGesture('none');

      // Get AI response from llama3.2 with streaming
      console.log('🤖 Getting AI response from llama3.2...');
      
      // Add placeholder message that will be updated
      const tempMsgIndex = messages.length + 1;
      const avatarMsg = {
        role: 'avatar',
        content: '',
        timestamp: new Date(),
        isStreaming: true
      };
      setMessages(prev => [...prev, avatarMsg]);
      
      let streamedText = '';
      const needsTranslation = currentLanguage !== 'en';
      
      // Call AI service with streaming callback
      let aiResponseData = await aiService.getResponse(userMessage, (chunk) => {
        streamedText += chunk;
        // Update the message in real-time for English
        if (!needsTranslation) {
          setMessages(prev => {
            const updated = [...prev];
            updated[updated.length - 1] = {
              ...updated[updated.length - 1],
              content: streamedText
            };
            return updated;
          });
        }
      });
      
      let aiMessage = aiResponseData.message || aiResponseData;
      
      console.log('💬 AI message:', aiMessage);

      // Use emotion agent to analyze the response and determine expression
      console.log('🧠 Emotion Agent: Analyzing AI response for appropriate expression...');
      const responseEmotion = await emotionService.analyzeConversationContext(userMessage, aiMessage);
      console.log('🎭 Emotion Agent chose:', responseEmotion);
      setCurrentExpression(responseEmotion);

      // Translate response if needed using transindic3 with streaming
      if (needsTranslation) {
        console.log(`Translating to ${currentLanguage}...`);
        let translatedText = '';
        aiMessage = await translationService.translate(aiMessage, currentLanguage, 'en', (chunk) => {
          translatedText += chunk;
          // Update message in real-time with translated chunks
          setMessages(prev => {
            const updated = [...prev];
            updated[updated.length - 1] = {
              ...updated[updated.length - 1],
              content: translatedText
            };
            return updated;
          });
        });
        console.log('Translated response:', aiMessage);
      }
      
      // Mark streaming as complete
      setMessages(prev => {
        const updated = [...prev];
        updated[updated.length - 1] = {
          ...updated[updated.length - 1],
          content: aiMessage,
          isStreaming: false
        };
        return updated;
      });

      // Brief delay to ensure expression change is visible before speaking
      await new Promise(resolve => setTimeout(resolve, 200));

      // Keep gesture none - no gestures during talking
      setCurrentGesture('none');

      // Now speak the response with the emotion agent's chosen expression
      await speakResponse(aiMessage, currentLanguage, responseEmotion);

    } catch (error) {
      console.error('Error in handleSendMessage:', error);
      
      const errorMsg = {
        role: 'avatar',
        content: 'Sorry, I encountered an error. Please try again.',
        timestamp: new Date()
      };
      setMessages(prev => [...prev, errorMsg]);
      setCurrentAnimation('idle');
      setCurrentExpression('worried');
      setCurrentGesture('none');
    }
  };

  /**
   * Handle voice input from VoiceControl
   */
  const handleVoiceInput = (transcript) => {
    if (transcript && transcript.trim()) {
      handleSendMessage(transcript);
    }
  };

  /**
   * Speak the avatar response with realistic human-like lip-sync and AI-powered dynamic expressions
   */
  /**
   * Handle read again - speak the message again
   */
  const handleReadAgain = async (message, expression = 'neutral') => {
    if (isAvatarSpeaking) {
      console.log('Avatar is already speaking, ignoring read again request');
      return;
    }
    
    console.log('Reading message again:', message);
    
    // Set expression
    setCurrentExpression(expression);
    
    // Brief delay to ensure expression change is visible
    await new Promise(resolve => setTimeout(resolve, 200));
    
    // Speak the message
    await speakResponse(message, currentLanguage, expression);
  };

  const speakResponse = async (text, language = 'en', initialExpression = 'neutral') => {
    console.log('Starting speech with realistic lip-sync:', text);
    console.log('🌐 Speech language:', language);
    console.log('🎭 Initial expression:', initialExpression);
    setCurrentAnimation('idle');
    setIsAvatarSpeaking(true);
    setCurrentGesture('none');
    
    let mouthAnimationFrame = null;
    let wordIndex = 0;
    const words = text.split(' ');
    let currentWordStart = Date.now();
    let animationStartTime = null;
    let lastExpressionChange = Date.now();
    let lastAnalyzedSegment = '';
    
    // Natural expression variations for more realistic speech
    const expressionVariations = {
      'neutral': ['neutral', 'thinking', 'neutral'],
      'happy': ['happy', 'neutral', 'happy'],
      'sad': ['sad', 'worried', 'sad'],
      'thinking': ['thinking', 'neutral', 'thinking'],
      'surprised': ['surprised', 'neutral', 'happy'],
      'worried': ['worried', 'sad', 'neutral']
    };
    
    let expressionCycle = 0;
    const baseExpression = initialExpression;
    
    // Expression-based mouth intensity modifiers for realistic coordination
    const expressionMouthModifiers = {
      'happy': 1.2,      // Wider mouth movements when happy
      'sad': 0.7,        // Smaller, subdued movements when sad
      'surprised': 1.3,  // More open mouth when surprised
      'angry': 0.9,      // Tighter jaw when angry
      'thinking': 0.8,   // More controlled when thinking
      'worried': 0.75,   // Tense, restricted movements
      'neutral': 1.0     // Normal movements
    };
    
    let currentExpressionModifier = expressionMouthModifiers[baseExpression] || 1.0;
    
    // More realistic mouth animation with varied patterns
    const animateMouth = () => {
      const now = Date.now();
      const elapsed = now - currentWordStart;
      
      // Create varied mouth movements like real speech
      const fast = Math.sin(now * 0.02) * 0.15;
      const medium = Math.sin(now * 0.008) * 0.2;
      const slow = Math.sin(now * 0.003) * 0.1;
      const microVariation = (Math.random() - 0.5) * 0.04;
      
      let intensity = 0.25 + fast + medium + slow + microVariation;
      
      // Apply expression-based modifier for coordinated movement
      intensity *= currentExpressionModifier;
      
      // Add pauses between words
      if (elapsed > 250 && elapsed < 280) {
        intensity *= 0.2;
      }
      
      // Add subtle variations based on expression
      if (currentExpression === 'happy') {
        intensity += Math.sin(now * 0.01) * 0.05; // Slight smile variation
      } else if (currentExpression === 'sad' || currentExpression === 'worried') {
        intensity -= 0.03; // Slightly less open
      }
      
      intensity = Math.max(0.08, Math.min(0.5, intensity));
      setMouthValue(intensity);
      mouthAnimationFrame = requestAnimationFrame(animateMouth);
    };

    try {
      await speechService.speak(
        text,
        () => {
          console.log('🗣️ Speech started - realistic lip-sync active');
          setIsAvatarSpeaking(true);
          // Start mouth animation ONLY when speech actually begins
          animationStartTime = Date.now();
          currentWordStart = animationStartTime;
          if (!mouthAnimationFrame) {
            mouthAnimationFrame = requestAnimationFrame(animateMouth);
          }
        },
        () => {
          console.log('✅ Speech ended - mouth closing');
          if (mouthAnimationFrame) {
            cancelAnimationFrame(mouthAnimationFrame);
          }
          // Gradually close mouth
          let closeValue = mouthValue;
          const closeInterval = setInterval(() => {
            closeValue *= 0.7;
            setMouthValue(closeValue);
            if (closeValue < 0.05) {
              clearInterval(closeInterval);
              setMouthValue(0);
            }
          }, 30);
          
          setIsAvatarSpeaking(false);
          setCurrentAnimation('idle');
          // Keep expression a bit longer before returning to neutral
          setTimeout(() => {
            setCurrentExpression('neutral');
          }, 2000);
          setCurrentGesture('none');
        },
        async (event, word) => {
          // Word boundary callback - use emotion agent for dynamic expression changes
          wordIndex++;
          currentWordStart = Date.now();
          
          // Natural micro-expressions every 1.5-2.5 seconds like humans
          const timeSinceLastChange = Date.now() - lastExpressionChange;
          const randomInterval = 1500 + Math.random() * 1000; // 1.5-2.5 seconds
          
          if (timeSinceLastChange > randomInterval) {
            const variations = expressionVariations[baseExpression] || ['neutral', 'thinking', 'neutral'];
            const nextExpression = variations[expressionCycle % variations.length];
            
            console.log('🎭 Natural expression shift:', nextExpression);
            setCurrentExpression(nextExpression);
            
            // Update mouth modifier when expression changes
            currentExpressionModifier = expressionMouthModifiers[nextExpression] || 1.0;
            
            expressionCycle++;
            lastExpressionChange = Date.now();
          }
          
          // Build context (last 8-10 words) for emotion analysis
          const contextStart = Math.max(0, wordIndex - 8);
          const contextWords = words.slice(contextStart, wordIndex + 1).join(' ');
          
          // Analyze context every 3-4 seconds for major expression changes
          const newContent = contextWords !== lastAnalyzedSegment;
          
          if (timeSinceLastChange > 3500 && newContent && contextWords.length > 25) {
            // Use emotion agent to analyze text segment
            const detectedEmotion = await emotionService.analyzeTextSegment(
              contextWords, 
              emotionService.getCurrentEmotion()
            );
            
            if (detectedEmotion && detectedEmotion !== baseExpression) {
              console.log('🎭 Emotion Agent: Major expression change →', detectedEmotion);
              setCurrentExpression(detectedEmotion);
              
              // Update mouth modifier for detected emotion
              currentExpressionModifier = expressionMouthModifiers[detectedEmotion] || 1.0;
              
              lastExpressionChange = Date.now();
              lastAnalyzedSegment = contextWords;
            }
          }
          
          // Analyze word for mouth intensity with expression coordination
          const baseIntensity = speechService.getMouthIntensityForText(word);
          const adjustedIntensity = baseIntensity * currentExpressionModifier;
          setMouthValue(Math.min(adjustedIntensity * 0.7, 0.5));
          
          setTimeout(() => {
            const phoneme = speechService.getPhonemeFromWord(word);
            const phonemeIntensity = phoneme.intensity * currentExpressionModifier;
            setMouthValue(Math.min(phonemeIntensity * 0.6, 0.45));
          }, 50);
        },
        (phoneme, word) => {
          // Phoneme callback - precise mouth shapes
          // This adds extra detail to the lip sync
        },
        language  // Pass language to speech service
      );
    } catch (error) {
      console.error('Speech error:', error);
      if (mouthAnimationFrame) {
        cancelAnimationFrame(mouthAnimationFrame);
      }
      setMouthValue(0);
      setIsAvatarSpeaking(false);
      setCurrentAnimation('idle');
      setCurrentExpression('neutral');
      setCurrentGesture('none');
    }
  };

  /**
   * Handle animation change from AnimationController
   */
  const handleAnimationChange = (animationId) => {
    if (!isAvatarSpeaking) {
      setCurrentAnimation(animationId);
      
      if (animationId !== 'idle') {
        setTimeout(() => {
          setCurrentAnimation('idle');
        }, 3000);
      }
    }
  };

  /**
   * Handle expression change from AnimationController
   */
  const handleExpressionChange = (expressionId) => {
    console.log('Expression changed to:', expressionId);
    setCurrentExpression(expressionId);
    
    // Auto-return to neutral after 5 seconds
    if (expressionId !== 'neutral') {
      setTimeout(() => {
        setCurrentExpression('neutral');
      }, 5000);
    }
  };

  /**
   * Handle gesture change from AnimationController
   * Only allow gestures when avatar is NOT speaking
   */
  const handleGestureChange = (gestureId) => {
    // Block gesture changes while speaking
    if (isAvatarSpeaking) {
      console.log('Gesture blocked - avatar is speaking');
      return;
    }
    
    console.log('Gesture changed to:', gestureId);
    setCurrentGesture(gestureId);
    
    // Auto-return to none after 5 seconds
    if (gestureId !== 'none') {
      setTimeout(() => {
        setCurrentGesture('none');
      }, 5000);
    }
  };

  /**
   * Handle file upload
   */
  const handleFileUploaded = async (file) => {
    try {
      console.log('📄 Processing uploaded file:', file.name);
      
      // Extract text from file using improved PDF parsing
      const documentText = await documentService.extractText(file);
      console.log('✅ Extracted text length:', documentText.length, 'characters');
      
      // Store document with chunking
      const docInfo = documentService.storeDocument(documentText);
      console.log(`📚 Document stored: ${docInfo.chunks} chunks`);
      
      // Set document context in AI service
      aiService.setDocumentContext(true);
      
      // Add system message with more detail
      const systemMsg = {
        role: 'avatar',
        content: `I've successfully loaded "${file.name}" (${docInfo.chunks} sections, ${Math.round(docInfo.totalLength / 1000)}K characters). Ask me any questions about it!`,
        timestamp: new Date()
      };
      setMessages(prev => [...prev, systemMsg]);
      
    } catch (error) {
      console.error('❌ Error processing file:', error);
      
      // Show error message to user
      const errorMsg = {
        role: 'avatar',
        content: `Sorry, I couldn't process "${file.name}". Error: ${error.message}`,
        timestamp: new Date()
      };
      setMessages(prev => [...prev, errorMsg]);
      throw error;
    }
  };

  /**
   * Handle file removal
   */
  const handleFileRemoved = () => {
    aiService.clearDocumentContext();
    
    const systemMsg = {
      role: 'avatar',
      content: 'Document removed. Ask me anything!',
      timestamp: new Date()
    };
    setMessages(prev => [...prev, systemMsg]);
  };

  /**
   * Handle language change
   */
  const handleLanguageChange = (language) => {
    setCurrentLanguage(language);
    console.log('Language changed to:', language);
    
    const langName = translationService.getSupportedLanguages()[language];
    const systemMsg = {
      role: 'avatar',
      content: `Language changed to ${langName}. I will now respond in ${langName}.`,
      timestamp: new Date()
    };
    setMessages(prev => [...prev, systemMsg]);
  };

  /**
   * Handle curriculum button click - navigate to curriculum view
   */
  const handleCurriculumClick = () => {
    setCurrentView('curriculum');
    setSelectedClass(null);
    setSyllabusContent(null);
  };

  /**
   * Handle back to home
   */
  const handleBackToHome = () => {
    setCurrentView('home');
    setSelectedClass(null);
    setSyllabusContent(null);
    setCurrentPdf(null);
  };

  /**
   * Handle class selection from curriculum
   */
  const handleClassSelect = async (classNumber) => {
    console.log('Class selected:', classNumber);
    setSelectedClass(classNumber);
    
    try {
      // Load the corresponding PDF from public/syllbi folder
      const pdfPath = `/syllbi/class${classNumber}.pdf`;
      const response = await fetch(pdfPath);
      
      if (!response.ok) {
        throw new Error(`Could not find syllabus for Class ${classNumber}`);
      }
      
      const blob = await response.blob();
      const file = new File([blob], `class${classNumber}.pdf`, { type: 'application/pdf' });
      
      // Extract text content from PDF for display
      const text = await documentService.extractText(file);
      setSyllabusContent(text);
      setCurrentPdf(pdfPath);
      
      // Process the PDF using the existing file upload handler
      await handleFileUploaded(file);
      
      const systemMsg = {
        role: 'avatar',
        content: `Great! I've loaded the Class ${classNumber} syllabus. You can now ask me any questions about Class ${classNumber} topics!`,
        timestamp: new Date()
      };
      setMessages(prev => [...prev, systemMsg]);
      
    } catch (error) {
      console.error('Error loading syllabus:', error);
      
      const errorMsg = {
        role: 'avatar',
        content: `I couldn't load the Class ${classNumber} syllabus. Please make sure the file exists at public/syllbi/class${classNumber}.pdf`,
        timestamp: new Date()
      };
      setMessages(prev => [...prev, errorMsg]);
    }
  };

  return (
    <div className="App">
      {/* Background */}
      <div className="app-background" />

      {/* Logo */}
      <div className="app-logo">
        <img src="/logo.png" alt="yugantaAi Logo" className="logo-image" />
      </div>

      {/* HOME VIEW - Curriculum Button */}
      {currentView === 'home' && (
        <div className="curriculum-section">
          <button className="curriculum-button" onClick={handleCurriculumClick}>
            curriculum
          </button>
        </div>
      )}

      {/* CURRICULUM VIEW - Class Buttons on Left */}
      {currentView === 'curriculum' && (
        <div className="class-sidebar">
          <button className={`class-button ${selectedClass === 6 ? 'active' : ''}`} onClick={() => handleClassSelect(6)}>class 6</button>
          <button className={`class-button ${selectedClass === 7 ? 'active' : ''}`} onClick={() => handleClassSelect(7)}>class 7</button>
          <button className={`class-button ${selectedClass === 8 ? 'active' : ''}`} onClick={() => handleClassSelect(8)}>class 8</button>
          <button className={`class-button ${selectedClass === 9 ? 'active' : ''}`} onClick={() => handleClassSelect(9)}>class 9</button>
          <button className={`class-button ${selectedClass === 10 ? 'active' : ''}`} onClick={() => handleClassSelect(10)}>class 10</button>
        </div>
      )}

      <AnimationController
        onAnimationChange={handleAnimationChange}
        onExpressionChange={handleExpressionChange}
        onGestureChange={handleGestureChange}
        currentAnimation={currentAnimation}
        isAvatarSpeaking={isAvatarSpeaking}
      />

      <VoiceControl
        onVoiceInput={handleVoiceInput}
        isAvatarSpeaking={isAvatarSpeaking}
      />

      {/* HOME VIEW - Central File Upload Section */}
      {currentView === 'home' && (
        <div className="central-file-upload">
          <FileUpload
            onFileUploaded={handleFileUploaded}
            onFileRemoved={handleFileRemoved}
            supportedFormats={documentService.getSupportedFormats()}
          />
        </div>
      )}

      {/* CURRICULUM VIEW - Syllabus Content Display */}
      {currentView === 'curriculum' && selectedClass && (
        <div className="syllabus-container">
          <div className="syllabus-content">
            <object
              data={`/syllbi/class${selectedClass}.pdf#toolbar=0&navpanes=0&scrollbar=1&view=FitH`}
              type="application/pdf"
              className="pdf-embed"
            >
              <embed
                src={`/syllbi/class${selectedClass}.pdf#toolbar=0&navpanes=0&scrollbar=1&view=FitH`}
                type="application/pdf"
                className="pdf-embed"
              />
            </object>
          </div>
        </div>
      )}

      <ChatInterface
        onSendMessage={handleSendMessage}
        onReadAgain={handleReadAgain}
        messages={messages}
        isAvatarSpeaking={isAvatarSpeaking}
        languageSelector={
          <LanguageSelector
            currentLanguage={currentLanguage}
            onLanguageChange={handleLanguageChange}
            supportedLanguages={translationService.getSupportedLanguages()}
          />
        }
        avatarCanvas={
          <Canvas
            camera={{ 
              position: [0, 1.6, 5.5],
              fov: 15
            }}
            style={{ 
              width: '100%',
              height: '100%',
              background: 'transparent'
            }}
          >
            <ambientLight intensity={0.8} />
            <directionalLight position={[0, 5, 5]} intensity={1} />
            
            <LipSyncAvatar 
              url="/avatar1.glb"
              animation="idle"
              mouthValue={mouthValue}
              expression={currentExpression}
              gesture={currentGesture}
              position={[0, -4, 0]}
              scale={2.5}
            />
          </Canvas>
        }
      />

      <audio ref={audioRef} style={{ display: 'none' }} />
    </div>
  );
}

export default App;