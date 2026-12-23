import { useEffect, useRef, useState } from 'react';
import { askYara, detectTamil } from '../utils/yaraBrain.js';

const POSE_SRC = {
  waving: '/yara/waving.png',
  thinking: '/yara/thinking.png',
  announcing: '/yara/announcing.png',
  listening: '/yara/listening.png',
  guiding: '/yara/guiding.png',
  success: '/yara/success.png'
};

const QUICK_PROMPTS = {
  patient: {
    en: [
      'How long should I wait?',
      'How many patients are ahead of me?',
      'What is the current token?',
      'Is my doctor available? Which room?'
    ],
    ta: [
      'எவ்வளவு நேரம் காத்திருக்க வேண்டும்?',
      'எனக்கு முன்னால் எத்தனை பேர்?',
      'தற்போதைய டோக்கன் என்ன?',
      'மருத்துவர் இருக்கிறாரா? எந்த அறை?'
    ]
  },
  doctor: {
    en: [
      'How many patients are waiting?',
      'Who is next?',
      'How many OP and IP patients do I have?',
      'When does my shift end, and who is next on duty?'
    ],
    ta: [
      'எத்தனை நோயாளிகள் காத்திருக்கிறார்கள்?',
      'அடுத்த நோயாளி யார்?',
      'OP மற்றும் IP நோயாளிகள் எத்தனை?',
      'ஷிப்ட் எப்போது முடியும், அடுத்த டாக்டர் யார்?'
    ]
  }
};

function speakText(text, lang) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    const isTamil = lang === 'ta' || detectTamil(text);
    utter.lang = isTamil ? 'ta-IN' : 'en-IN';
    utter.rate = 1.0;
    window.speechSynthesis.speak(utter);
  } catch {
    // ignore speech synthesis errors
  }
}

export default function YaraAssistant({
  role, // 'patient' | 'doctor'
  patientData = null,
  doctorData = null
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [lang, setLang] = useState('en'); // 'en' | 'ta'
  const [pose, setPose] = useState('waving');
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [isListening, setIsListening] = useState(false);
  const [input, setInput] = useState('');
  const [announcement, setAnnouncement] = useState(null); // { text, id }
  const [messages, setMessages] = useState(() => [
    {
      id: 'welcome',
      sender: 'yara',
      text:
        role === 'doctor'
          ? 'Hello Doctor! I am YARA, your live queue & shift guide. Ask by typing or voice in English or Tamil.'
          : 'Hello! I am YARA, your VarisaiX queue guide. Ask me about your wait time, token, or doctor room in English or Tamil.'
    }
  ]);

  const announcedAlertIdsRef = useRef(new Set());
  const announcedTurnRef = useRef(null);
  const recognitionRef = useRef(null);
  const thinkTimerRef = useRef(null);
  const messagesEndRef = useRef(null);

  const speechSupported =
    typeof window !== 'undefined' &&
    Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isOpen]);

  useEffect(() => {
    return () => {
      if (thinkTimerRef.current) window.clearTimeout(thinkTimerRef.current);
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  // Doctor: immediately announce new unacknowledged emergency alerts
  useEffect(() => {
    if (role !== 'doctor' || !doctorData?.alerts) return;
    const unack = doctorData.alerts.filter((a) => !a.acknowledged);
    if (unack.length === 0) return;

    const latest = unack[0];
    if (announcedAlertIdsRef.current.has(latest.id)) return;
    announcedAlertIdsRef.current.add(latest.id);

    const msgText =
      lang === 'ta'
        ? `அவசர எச்சரிக்கை! ${latest.patient} (${latest.location}) — ${latest.priority}: ${latest.note}`
        : `Emergency Alert! ${latest.patient} at ${latest.location} (${latest.priority}): ${latest.note}`;

    setPose('announcing');
    setAnnouncement({ id: latest.id, text: msgText });
    setMessages((prev) => [
      ...prev,
      { id: `alert-${latest.id}`, sender: 'yara', text: msgText, isAlert: true }
    ]);

    if (voiceEnabled) speakText(msgText, lang);
  }, [role, doctorData?.alerts, lang, voiceEnabled]);

  // Patient: announce "Get ready" (<=2 ahead) and "It's your turn"
  useEffect(() => {
    if (role !== 'patient' || !patientData?.status?.tokenInfo) return;
    const info = patientData.status.tokenInfo;
    const key = `${info.token}-${info.status}-${info.patientsAhead}`;
    if (announcedTurnRef.current === key) return;

    if (info.status === 'consulting') {
      announcedTurnRef.current = key;
      const msg =
        lang === 'ta'
          ? `டோக்கன் ${info.token}: இப்போது உங்கள் முறை! ${patientData.status.roomNumber || 'ஆலோசனை அறை'}க்குச் செல்லவும்.`
          : `Live update! Token ${info.token} — It's your turn! Please proceed to ${patientData.status.roomNumber || 'the consultation room'}.`;
      setPose('announcing');
      setAnnouncement({ id: key, text: msg });
      if (voiceEnabled) speakText(msg, lang);
    } else if (info.status === 'waiting' && info.patientsAhead > 0 && info.patientsAhead <= 2) {
      announcedTurnRef.current = key;
      const msg =
        lang === 'ta'
          ? `தயாராக இருங்கள்! டோக்கன் ${info.token}-க்கு முன்னால் ${info.patientsAhead} பேர் மட்டுமே உள்ளனர்.`
          : `Get ready! Only ${info.patientsAhead} ${info.patientsAhead === 1 ? 'patient is' : 'patients are'} ahead of token ${info.token}.`;
      setPose('announcing');
      setAnnouncement({ id: key, text: msg });
    }
  }, [role, patientData?.status?.tokenInfo, lang, voiceEnabled]);

  const handleAsk = (questionText) => {
    const clean = String(questionText || '').trim();
    if (!clean) return;

    const userMsg = {
      id: `u-${Date.now()}`,
      sender: 'user',
      text: clean
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setPose('thinking');

    if (thinkTimerRef.current) window.clearTimeout(thinkTimerRef.current);
    thinkTimerRef.current = window.setTimeout(() => {
      const reply = askYara({
        query: clean,
        role,
        lang,
        patientData,
        doctorData
      });
      setPose(reply.pose || 'guiding');
      setMessages((prev) => [
        ...prev,
        { id: `y-${Date.now()}`, sender: 'yara', text: reply.text }
      ]);
      if (voiceEnabled) {
        speakText(reply.text, detectTamil(reply.text) ? 'ta' : lang);
      }
    }, 340);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    handleAsk(input);
  };

  const toggleListening = () => {
    if (!speechSupported) return;

    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      setPose('waving');
      return;
    }

    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    const rec = new SpeechRecognition();
    rec.lang = lang === 'ta' ? 'ta-IN' : 'en-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;

    rec.onstart = () => {
      setIsListening(true);
      setPose('listening');
    };

    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      setIsListening(false);
      if (transcript.trim()) {
        handleAsk(transcript);
      } else {
        setPose('waving');
      }
    };

    rec.onerror = () => {
      setIsListening(false);
      setPose('waving');
    };

    rec.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = rec;
    rec.start();
  };

  const quickList = QUICK_PROMPTS[role]?.[lang] || QUICK_PROMPTS.patient.en;

  return (
    <div className="yara-root">
      {/* Announcement State Bubble (from reference sheet) */}
      {announcement && !isOpen && (
        <div
          className="yara-announce-toast"
          role="status"
          onClick={() => {
            setIsOpen(true);
            setAnnouncement(null);
          }}
        >
          <span className="yara-announce-tag">
            {lang === 'ta' ? 'நேரலை அறிவிப்பு!' : 'Live Update!'}
          </span>
          <p>{announcement.text}</p>
          <button
            type="button"
            className="yara-announce-close"
            aria-label="Dismiss announcement"
            onClick={(e) => {
              e.stopPropagation();
              setAnnouncement(null);
              setPose('waving');
            }}
          >
            ×
          </button>
        </div>
      )}

      {/* Chat Drawer */}
      {isOpen && (
        <section
          className="yara-panel"
          role="dialog"
          aria-label="YARA AI Queue Assistant"
        >
          <header className="yara-panel-head">
            <div className="yara-head-left">
              <div className={`yara-avatar-ring pose-${pose}`}>
                <img
                  src={POSE_SRC[pose] || POSE_SRC.waving}
                  alt={`YARA ${pose}`}
                  className="yara-avatar-img"
                />
              </div>
              <div>
                <h2 className="yara-name">YARA</h2>
                <p className="yara-role-sub">
                  {isListening
                    ? lang === 'ta'
                      ? 'கேட்கிறேன்...'
                      : 'Listening...'
                    : pose === 'thinking'
                    ? lang === 'ta'
                      ? 'சரிபார்க்கிறேன்...'
                      : 'Checking live queue...'
                    : lang === 'ta'
                    ? 'நேரலை வரிசை உதவியாளர்'
                    : 'AI Queue & Care Guide'}
                </p>
              </div>
            </div>

            <div className="yara-head-controls">
              <button
                type="button"
                className="yara-chip-btn"
                onClick={() => setLang((l) => (l === 'en' ? 'ta' : 'en'))}
                title="Switch English / Tamil"
              >
                {lang === 'en' ? 'தமிழ்' : 'EN'}
              </button>
              <button
                type="button"
                className="yara-chip-btn"
                onClick={() => {
                  if (voiceEnabled && 'speechSynthesis' in window) {
                    window.speechSynthesis.cancel();
                  }
                  setVoiceEnabled((v) => !v);
                }}
                aria-pressed={voiceEnabled}
                title={voiceEnabled ? 'Mute voice reply' : 'Enable voice reply'}
              >
                {voiceEnabled ? '🔊' : '🔇'}
              </button>
              <button
                type="button"
                className="yara-close-btn"
                onClick={() => setIsOpen(false)}
                aria-label="Close YARA"
              >
                ×
              </button>
            </div>
          </header>

          <div className="yara-messages">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`yara-msg ${
                  m.sender === 'user' ? 'is-user' : 'is-yara'
                } ${m.isAlert ? 'is-alert' : ''}`}
              >
                {m.text}
              </div>
            ))}
            <div ref={messagesEndRef} />
          </div>

          <div className="yara-quick-row">
            {quickList.map((q) => (
              <button
                key={q}
                type="button"
                className="yara-quick-pill"
                onClick={() => handleAsk(q)}
              >
                {q}
              </button>
            ))}
          </div>

          <form className="yara-input-bar" onSubmit={handleSubmit}>
            <input
              type="text"
              className="yara-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                lang === 'ta'
                  ? 'தமிழில் அல்லது ஆங்கிலத்தில் கேளுங்கள்...'
                  : 'Ask YARA in English or Tamil...'
              }
              aria-label="Ask YARA"
            />
            {speechSupported && (
              <button
                type="button"
                className={`yara-mic-btn ${isListening ? 'is-listening' : ''}`}
                onClick={toggleListening}
                aria-label={isListening ? 'Stop voice input' : 'Speak to YARA'}
                title={lang === 'ta' ? 'தமிழ் / EN குரல்' : 'Voice input'}
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                  <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                  <line x1="12" x2="12" y1="19" y2="22" />
                </svg>
              </button>
            )}
            <button type="submit" className="yara-send-btn">
              {lang === 'ta' ? 'கேள்' : 'Ask'}
            </button>
          </form>
        </section>
      )}

      {/* Bottom-Right Floating Peeking/Hover Button (from reference sheet) */}
      <button
        type="button"
        className={`yara-fab ${isOpen ? 'is-open' : ''} ${
          announcement ? 'is-announcing' : ''
        }`}
        onClick={() => {
          setIsOpen((o) => !o);
          setAnnouncement(null);
          if (!isOpen) setPose('waving');
        }}
        aria-label={isOpen ? 'Close YARA Assistant' : 'Open YARA Assistant'}
      >
        <span className="yara-hello-pill" aria-hidden="true">
          {lang === 'ta' ? 'வணக்கம்!' : 'Hello!'}
        </span>
        <span className="yara-fab-circle">
          <img
            src={POSE_SRC[isOpen ? pose : announcement ? 'announcing' : 'waving']}
            alt="YARA AI Assistant"
            className="yara-fab-img"
          />
        </span>
        <span className="yara-fab-badge" aria-hidden="true">
          💬
        </span>
      </button>
    </div>
  );
}
