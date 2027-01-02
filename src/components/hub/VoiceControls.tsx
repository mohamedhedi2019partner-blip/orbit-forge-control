import { useEffect, useRef, useState } from "react";
import {
  extractSpeechTranscript,
  getSpeechRecognitionConstructor,
  getSpeechRecognitionErrorMessage,
  selectArabicVoice,
  type RecognitionWindow,
  type SpeechRecognitionLike,
} from "@/lib/voice";

type VoiceInputProps = {
  disabled?: boolean;
  onTranscript: (transcript: string) => void;
};

export function VoiceInput({ disabled = false, onTranscript }: VoiceInputProps) {
  const [consent, setConsent] = useState(false);
  const [listening, setListening] = useState(false);
  const [message, setMessage] = useState("");
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const recognitionConstructor =
    typeof window === "undefined"
      ? null
      : getSpeechRecognitionConstructor(window as RecognitionWindow);

  useEffect(
    () => () => {
      recognitionRef.current?.abort();
    },
    [],
  );

  function toggleListening() {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    if (!recognitionConstructor || !consent || disabled) return;

    const recognition = new recognitionConstructor();
    recognition.lang = "ar-TN";
    recognition.interimResults = false;
    recognition.continuous = false;
    recognition.onresult = (event) => {
      const transcript = extractSpeechTranscript(event);
      if (transcript) onTranscript(transcript);
    };
    recognition.onerror = (event) => {
      setMessage(getSpeechRecognitionErrorMessage(event.error));
      setListening(false);
    };
    recognition.onend = () => {
      recognitionRef.current = null;
      setListening(false);
    };

    recognitionRef.current = recognition;
    setMessage("");
    try {
      recognition.start();
      setListening(true);
    } catch {
      recognitionRef.current = null;
      setListening(false);
      setMessage("تعذّر بدء الميكروفون؛ تحقق من إذن المتصفح والجهاز.");
    }
  }

  return (
    <div className="space-y-2 rounded-lg border border-border p-3">
      <p className="text-xs text-muted-foreground">
        الإملاء يستعمل خدمة التعرّف المدمجة في المتصفح وقد تعالج الصوت خارج الجهاز. النص لا يُرسل
        للفريق إلا بعد مراجعته والضغط على زر التشغيل.
      </p>
      <label className="flex items-start gap-2 text-xs">
        <input
          type="checkbox"
          checked={consent}
          disabled={disabled || listening}
          onChange={(event) => setConsent(event.target.checked)}
          className="mt-0.5"
        />
        أوافق على معالجة المتصفح للصوت عند تشغيل الإملاء.
      </label>
      {recognitionConstructor ? (
        <button
          type="button"
          onClick={toggleListening}
          disabled={disabled || (!consent && !listening)}
          className="min-h-11 rounded-lg border border-border px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
        >
          {listening ? "إيقاف الإملاء" : "إملاء صوتي"}
        </button>
      ) : (
        <p className="text-xs text-muted-foreground">
          الإملاء الصوتي غير مدعوم في هذا المتصفح؛ استعمل ميكروفون لوحة المفاتيح أو اكتب المهمة.
        </p>
      )}
      {message && (
        <p className="text-xs text-destructive" role="status">
          {message}
        </p>
      )}
    </div>
  );
}

type VoiceOutputProps = {
  text: string;
};

export function VoiceOutput({ text }: VoiceOutputProps) {
  const [speaking, setSpeaking] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(
    () => () => {
      if (typeof window !== "undefined" && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    },
    [],
  );

  if (!text.trim()) return null;

  const supported =
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    typeof SpeechSynthesisUtterance !== "undefined";

  function toggleSpeaking() {
    if (!supported) {
      setMessage("النطق الصوتي غير مدعوم في هذا المتصفح.");
      return;
    }

    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }

    const utterance = new SpeechSynthesisUtterance(text.trim());
    utterance.lang = "ar-TN";
    utterance.voice = selectArabicVoice(window.speechSynthesis.getVoices());
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => {
      setSpeaking(false);
      setMessage("تعذّر تشغيل صوت الجهاز؛ جرّب القراءة النصية.");
    };
    setMessage("");
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
    setSpeaking(true);
  }

  return (
    <div className="mt-3 space-y-2">
      <button
        type="button"
        onClick={toggleSpeaking}
        disabled={!supported}
        className="min-h-11 rounded-lg border border-border px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
      >
        {speaking ? "إيقاف الصوت" : "اقرأ الإجابة بصوت"}
      </button>
      <p className="text-xs text-muted-foreground">
        يستعمل الصوت المتاح في الجهاز أو المتصفح؛ قد لا يتوفر صوت باللهجة التونسية.
      </p>
      {message && (
        <p className="text-xs text-destructive" role="status">
          {message}
        </p>
      )}
    </div>
  );
}
