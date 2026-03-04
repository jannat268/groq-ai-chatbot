const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const Groq = require('groq-sdk');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 5000;

// Initialize Groq client
const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY,
});

// Middleware
app.use(helmet());
app.use(cors({
  origin: 'http://localhost:3000',
  credentials: true
}));
app.use(morgan('combined'));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Enhanced chatbot logic using Groq API
const getGroqChatCompletion = async (userMessage, conversationHistory = []) => {
  try {
    // Prepare the conversation context
    const messages = [
      {
        role: 'system',
        content: `You are a helpful, friendly, and knowledgeable AI assistant. 
        Keep your responses conversational, informative, and engaging. 
        If you don't know something, be honest about it. 
        Try to be helpful and provide useful information when possible.`
      },
      // Add conversation history for context (last 5 messages)
      ...conversationHistory.slice(-5),
      {
        role: 'user',
        content: userMessage
      }
    ];

    const chatCompletion = await groq.chat.completions.create({
      messages: messages,
      model: 'llama-3.1-8b-instant',
      temperature: 0.7,
      max_tokens: 1024,
      top_p: 1,
      stream: false,
    });

    return chatCompletion.choices[0]?.message?.content || "I'm sorry, I couldn't generate a response right now.";
  } catch (error) {
    console.error('Groq API Error:', error);
    
    // Enhanced error logging
    console.error('Error details:', {
      message: error.message,
      status: error.status,
      code: error.code
    });
    
    // Fallback responses if Groq API fails
    const fallbackResponses = [
      "I'm having trouble connecting to my AI service right now. Please try again in a moment!",
      "Sorry, I'm experiencing some technical difficulties. Can you rephrase your question?",
      "I'm temporarily unavailable. Please try again shortly!",
    ];
    
    return fallbackResponses[Math.floor(Math.random() * fallbackResponses.length)];
  }
};

// Store conversation history (in production, use a database)
const conversationStore = new Map();

// Routes
app.get('/', (req, res) => {
  res.json({ 
    message: 'AI Chatbot API powered by Groq is running!',
    version: '2.0.0',
    
    endpoints: {
      chat: '/api/chat',
      health: '/health',
      test: '/test-groq',
      clear_history: '/api/clear-history'
    }
  });
});

// 🧪 TEST GROQ API KEY ENDPOINT
app.get('/test-groq', async (req, res) => {
  try {
    const testCompletion = await groq.chat.completions.create({
      messages: [{ role: 'user', content: 'Say hello' }],
      model: 'llama-3.1-8b-instant',
      max_tokens: 50,
    });
    
    res.json({
      success: true,
      message: testCompletion.choices[0]?.message?.content,
      model: 'llama-3.1-8b-instant',
      api_key_status: 'Working ✅'
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message,
      status: error.status,
      api_key_status: 'Failed ❌'
    });
  }
});

app.post('/api/chat', async (req, res) => {
  try {
    const { message, sessionId = 'default' } = req.body;
    
    if (!message) {
      return res.status(400).json({ 
        error: 'Message is required' 
      });
    }

    // Validate Groq API key
    if (!process.env.GROQ_API_KEY) {
      return res.status(500).json({
        error: 'Groq API key not configured'
      });
    }

    // Get or create conversation history for this session
    if (!conversationStore.has(sessionId)) {
      conversationStore.set(sessionId, []);
    }
    
    const conversationHistory = conversationStore.get(sessionId);
    
    // Get AI response from Groq
    const aiResponse = await getGroqChatCompletion(message, conversationHistory);
    
    // Update conversation history
    conversationHistory.push(
      { role: 'user', content: message },
      { role: 'assistant', content: aiResponse }
    );
    
    // Keep only last 10 exchanges (20 messages) to manage memory
    if (conversationHistory.length > 20) {
      conversationHistory.splice(0, conversationHistory.length - 20);
    }
    
    conversationStore.set(sessionId, conversationHistory);
    
    res.json({ 
      message: aiResponse,
      timestamp: new Date().toISOString(),
      model: 'llama-3.1-8b-instant',
      session_id: sessionId
    });
    
  } catch (error) {
    console.error('Error processing chat message:', error);
    res.status(500).json({ 
      error: 'Internal server error',
      details: error.message 
    });
  }
});

// Clear conversation history endpoint
app.post('/api/clear-history', (req, res) => {
  const { sessionId = 'default' } = req.body;
  
  conversationStore.delete(sessionId);
  
  res.json({
    message: 'Conversation history cleared',
    session_id: sessionId,
    timestamp: new Date().toISOString()
  });
});

// Health check endpoint
app.get('/health', (req, res) => {
  const hasGroqKey = !!process.env.GROQ_API_KEY;
  
  res.json({ 
    status: 'OK',
    groq_api_configured: hasGroqKey,
    timestamp: new Date().toISOString()
  });
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ 
    error: 'Something went wrong!',
    details: process.env.NODE_ENV === 'development' ? err.message : undefined
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ 
    error: 'Endpoint not found',
    path: req.path,
    available_endpoints: ['/', '/api/chat', '/health', '/test-groq', '/api/clear-history']
  });
});

app.listen(PORT, () => {
  console.log(`🚀 AI Chatbot Server is running on port ${PORT}`);
  console.log(`📝 API URL: http://localhost:${PORT}`);
  console.log(`💬 Chat endpoint: http://localhost:${PORT}/api/chat`);
  console.log(`🧪 Test endpoint: http://localhost:${PORT}/test-groq`);
  console.log(`🤖 AI Model: llama-3.1-8b-instant`);
  console.log(`🔑 Groq API Key: ${process.env.GROQ_API_KEY ? '✅ Configured' : '❌ Missing'}`);
});