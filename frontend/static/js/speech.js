/**
 * DiagnosTwin AI - Speech-to-Text & Interactive Chat Controller
 */
class SpeechAssistant {
  constructor(options = {}) {
    this.micBtn = options.micBtn || document.getElementById('micBtn');
    this.chatInput = options.chatInput || document.getElementById('chatInput');
    this.chatMessages = options.chatMessages || document.getElementById('chatMessages');
    this.statusElem = options.statusElem || document.getElementById('speechStatus');
    this.voiceToggleBtn = options.voiceToggleBtn || document.getElementById('voiceReplyToggleBtn');
    this.onVitalsExtracted = options.onVitalsExtracted || null;

    this.recognition = null;
    this.isRecording = false;
    this.finalTranscript = '';
    this.submittedThisSession = false;
    this.currentAudio = null;
    this.currentAudioUrl = null;
    this.voiceReplyEnabled = localStorage.getItem('diagnostwin_voice_reply') !== 'false';

    this.initVoiceToggle();
    this.initSpeechRecognition();
  }

  initVoiceToggle() {
    if (!this.voiceToggleBtn) return;
    this.renderVoiceToggleState();
    this.voiceToggleBtn.addEventListener('click', () => {
      this.voiceReplyEnabled = !this.voiceReplyEnabled;
      localStorage.setItem('diagnostwin_voice_reply', String(this.voiceReplyEnabled));
      if (!this.voiceReplyEnabled) {
        this.stopAudioPlayback();
      }
      this.renderVoiceToggleState();
    });
  }

  renderVoiceToggleState() {
    if (!this.voiceToggleBtn) return;
    if (this.voiceReplyEnabled) {
      this.voiceToggleBtn.textContent = '🔊 Voice Reply: ON';
      this.voiceToggleBtn.style.background = '#ECFDF5';
      this.voiceToggleBtn.style.color = '#047857';
      this.voiceToggleBtn.style.borderColor = '#A7F3D0';
    } else {
      this.voiceToggleBtn.textContent = '🔇 Voice Reply: OFF';
      this.voiceToggleBtn.style.background = '#F1F5F9';
      this.voiceToggleBtn.style.color = '#64748B';
      this.voiceToggleBtn.style.borderColor = '#CBD5E1';
    }
  }

  stopAudioPlayback() {
    if (this.currentAudio) {
      try {
        this.currentAudio.pause();
        this.currentAudio.currentTime = 0;
      } catch (_) {}
      this.currentAudio = null;
    }
    if (this.currentAudioUrl) {
      URL.revokeObjectURL(this.currentAudioUrl);
      this.currentAudioUrl = null;
    }
    if ('speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch (_) {}
    }
  }

  initSpeechRecognition() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      if (this.statusElem) {
        this.statusElem.textContent = 'Voice input is not supported in this browser (use Chrome, Edge, or Safari), or type below.';
        this.statusElem.style.color = '#DC2626';
      }
      return;
    }

    try {
      this.recognition = new SpeechRecognition();
      this.recognition.continuous = true;
      this.recognition.interimResults = true;
      this.recognition.maxAlternatives = 1;
      this.recognition.lang = 'en-US';

      this.recognition.onstart = () => {
        this.isRecording = true;
        this.finalTranscript = '';
        this.submittedThisSession = false;
        if (this.micBtn) this.micBtn.classList.add('recording');
        if (this.statusElem) {
          this.statusElem.textContent = '🎙️ Listening... Speak your vitals or symptoms now (click mic again when done)';
          this.statusElem.style.color = '#DC2626';
        }
      };

      this.recognition.onresult = (event) => {
        let interim = '';
        let finalized = '';
        for (let i = 0; i < event.results.length; i++) {
          const res = event.results[i];
          if (res.isFinal) {
            finalized += res[0].transcript + ' ';
          } else {
            interim += res[0].transcript;
          }
        }
        this.finalTranscript = finalized.trim();
        const combined = (finalized + interim).trim();
        if (this.chatInput && combined) {
          this.chatInput.value = combined;
        }
      };

      this.recognition.onerror = (event) => {
        console.warn('Speech recognition error:', event.error);
        this.stopRecording();
        if (this.statusElem) {
          const errMessages = {
            'not-allowed': 'Microphone permission denied. Click the lock/mic icon in your browser address bar to allow microphone access.',
            'service-not-allowed': 'Speech recognition service blocked by browser settings. Use Chrome/Edge/Safari on localhost.',
            'audio-capture': 'No microphone detected. Please connect/enable a microphone and try again.',
            'no-speech': 'No speech detected. Click the mic and speak clearly closer to the microphone.',
            'network': 'Speech recognition network error. Check your internet connection and try again.',
          };
          this.statusElem.textContent = errMessages[event.error] || `Voice input error (${event.error}). Try clicking the mic again or type below.`;
          this.statusElem.style.color = '#DC2626';
        }
      };

      this.recognition.onend = () => {
        const hadText = this.chatInput && this.chatInput.value.trim().length > 0;
        this.stopRecording();
        if (hadText && !this.submittedThisSession) {
          this.submittedThisSession = true;
          this.handleSendMessage();
        }
      };
    } catch (err) {
      console.warn('SpeechRecognition initialization error:', err);
    }
  }

  async toggleRecording() {
    if (!this.recognition) {
      alert('Speech-to-Text requires a browser supporting Web Speech API (Chrome, Edge, or Safari). You can also type your message directly.');
      return;
    }

    if (!window.isSecureContext) {
      if (this.statusElem) {
        this.statusElem.textContent = 'Microphone requires localhost or HTTPS. Open http://localhost:8000/patient to use voice input.';
        this.statusElem.style.color = '#DC2626';
      }
      return;
    }

    if (this.isRecording) {
      try {
        this.recognition.stop();
      } catch (e) {
        this.stopRecording();
      }
      return;
    }

    this.stopAudioPlayback();

    // Ensure microphone permission is granted before starting SpeechRecognition
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach(t => t.stop());
      } catch (permErr) {
        console.warn('Microphone permission/device error:', permErr);
        if (this.statusElem) {
          this.statusElem.textContent = 'Microphone access is blocked or unavailable. Allow microphone permission in your browser and retry.';
          this.statusElem.style.color = '#DC2626';
        }
        return;
      }
    }

    try {
      if (this.chatInput) this.chatInput.value = '';
      this.recognition.start();
    } catch (e) {
      console.warn('Could not start recognition:', e);
      if (this.statusElem) {
        this.statusElem.textContent = 'Could not start microphone. Please wait a second and click the mic again.';
        this.statusElem.style.color = '#DC2626';
      }
    }
  }

  stopRecording() {
    this.isRecording = false;
    if (this.micBtn) this.micBtn.classList.remove('recording');
    if (this.statusElem) {
      this.statusElem.textContent = 'Click microphone to speak or type message below:';
      this.statusElem.style.color = 'var(--c-text-secondary)';
    }
  }

  async speakReply(text) {
    if (!this.voiceReplyEnabled || !text) return;
    this.stopAudioPlayback();

    const cleanText = text.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '').trim();
    if (!cleanText) return;

    try {
      const audioBlob = await API.synthesizeSpeech(cleanText);
      const audioUrl = URL.createObjectURL(audioBlob);
      const audio = new Audio(audioUrl);
      this.currentAudioUrl = audioUrl;
      this.currentAudio = audio;
      audio.onended = () => {
        if (this.currentAudioUrl === audioUrl) {
          URL.revokeObjectURL(audioUrl);
          this.currentAudioUrl = null;
          this.currentAudio = null;
        }
      };
      await audio.play();
      return;
    } catch (err) {
      console.warn('ElevenLabs TTS unavailable, falling back to browser speech:', err);
    }

    if (!('speechSynthesis' in window)) return;
    try {
      const utterance = new SpeechSynthesisUtterance(cleanText);
      utterance.lang = 'en-US';
      utterance.rate = 1.0;
      utterance.pitch = 1.0;
      window.speechSynthesis.speak(utterance);
    } catch (err) {
      console.warn('Speech synthesis error:', err);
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
      const patientId = document.getElementById('regPatientId')?.value
        || (typeof currentPatientId !== 'undefined' ? currentPatientId : null)
        || document.getElementById('patientIdSelect')?.value
        || 'P-101';
      const data = await API.sendChatMessage(patientId, msg);
      
      // Remove typing indicator and show reply in both text & voice
      typingIndicator.remove();
      this.appendMessage('bot', data.reply);
      this.speakReply(data.reply);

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
