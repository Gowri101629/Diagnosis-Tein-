/**
 * DiagnosTwin AI - Speech-to-Text & Interactive Chat Controller
 */
class SpeechAssistant {
  constructor(options = {}) {
    this.micBtn = options.micBtn || document.getElementById('micBtn');
    this.chatInput = options.chatInput || document.getElementById('chatInput');
    this.chatMessages = options.chatMessages || document.getElementById('chatMessages');
    this.statusElem = options.statusElem || document.getElementById('speechStatus');
    this.onVitalsExtracted = options.onVitalsExtracted || null;

    this.recognition = null;
    this.isRecording = false;
    this.initSpeechRecognition();
  }

  initSpeechRecognition() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      if (this.statusElem) {
        this.statusElem.textContent = 'Voice: Speech API not available in this browser. Use keyboard.';
      }
      return;
    }

    try {
      this.recognition = new SpeechRecognition();
      this.recognition.continuous = false;
      this.recognition.interimResults = true;
      this.recognition.lang = 'en-US';

      this.recognition.onstart = () => {
        this.isRecording = true;
        if (this.micBtn) this.micBtn.classList.add('recording');
        if (this.statusElem) {
          this.statusElem.textContent = '🎙️ Listening... Speak your vitals or symptoms now';
          this.statusElem.style.color = '#ff9e9b';
        }
      };

      this.recognition.onresult = (event) => {
        let transcript = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          transcript += event.results[i][0].transcript;
        }
        if (this.chatInput) {
          this.chatInput.value = transcript;
        }
      };

      this.recognition.onerror = (event) => {
        console.warn('Speech recognition event:', event.error);
        this.stopRecording();
        if (this.statusElem) {
          if (event.error === 'not-allowed') {
            this.statusElem.textContent = 'Microphone access blocked. Please allow mic in browser or type message.';
          } else {
            this.statusElem.textContent = `Mic ready. Click mic or type below.`;
          }
        }
      };

      this.recognition.onend = () => {
        this.stopRecording();
        if (this.chatInput && this.chatInput.value.trim().length > 0) {
          // Auto submit spoken message
          this.handleSendMessage();
        }
      };
    } catch (err) {
      console.warn('SpeechRecognition initialization error:', err);
    }
  }

  toggleRecording() {
    if (!this.recognition) {
      alert('Speech-to-Text requires a browser supporting Web Speech API (Chrome, Edge, Safari). You can also type your message directly.');
      return;
    }

    if (this.isRecording) {
      this.recognition.stop();
    } else {
      try {
        this.recognition.start();
      } catch (e) {
        console.warn('Could not start recognition:', e);
      }
    }
  }

  stopRecording() {
    this.isRecording = false;
    if (this.micBtn) this.micBtn.classList.remove('recording');
    if (this.statusElem) {
      this.statusElem.textContent = 'Click microphone to speak or type message below:';
      this.statusElem.style.color = 'var(--c-camel)';
    }
  }

  appendMessage(sender, text) {
    if (!this.chatMessages) return;
    const bubble = document.createElement('div');
    bubble.className = `chat-bubble ${sender}`;
    bubble.textContent = text;
    this.chatMessages.appendChild(bubble);
    this.chatMessages.scrollTop = this.chatMessages.scrollHeight;
  }

  async handleSendMessage() {
    if (!this.chatInput) return;
    const msg = this.chatInput.value.trim();
    if (!msg) return;

    this.appendMessage('user', msg);
    this.chatInput.value = '';

    // Show temporary thinking placeholder
    const typingIndicator = document.createElement('div');
    typingIndicator.className = 'chat-bubble bot';
    typingIndicator.innerHTML = '<em>DiagnosTwin AI is analyzing...</em>';
    this.chatMessages.appendChild(typingIndicator);
    this.chatMessages.scrollTop = this.chatMessages.scrollHeight;

    try {
      const patientId = document.getElementById('patientIdSelect')?.value || 'P-101';
      const data = await API.sendChatMessage(patientId, msg);
      
      // Remove typing indicator and show reply
      typingIndicator.remove();
      this.appendMessage('bot', data.reply);

      // If speech contained extractable vitals, populate form!
      if (data.extracted_vitals && Object.keys(data.extracted_vitals).length > 0) {
        if (typeof this.onVitalsExtracted === 'function') {
          this.onVitalsExtracted(data.extracted_vitals);
        }
      }
    } catch (err) {
      typingIndicator.remove();
      this.appendMessage('bot', 'Sorry, I encountered an issue analyzing your input. Please verify your connection.');
      console.error(err);
    }
  }
}
