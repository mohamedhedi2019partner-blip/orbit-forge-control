export interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

export interface SpeechRecognitionResultLike {
  readonly length: number;
  readonly [index: number]: SpeechRecognitionAlternativeLike;
}

export interface SpeechRecognitionEventLike {
  readonly resultIndex: number;
  readonly results: ArrayLike<SpeechRecognitionResultLike>;
}

export interface SpeechRecognitionErrorEventLike {
  readonly error: string;
}

export interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

export type RecognitionWindow = Window & {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
};

export function getSpeechRecognitionConstructor(
  target: Pick<RecognitionWindow, "SpeechRecognition" | "webkitSpeechRecognition">,
): SpeechRecognitionConstructor | null {
  return target.SpeechRecognition ?? target.webkitSpeechRecognition ?? null;
}

export function extractSpeechTranscript(event: SpeechRecognitionEventLike): string {
  const transcript: string[] = [];
  for (let index = event.resultIndex; index < event.results.length; index += 1) {
    const text = event.results[index]?.[0]?.transcript.trim();
    if (text) transcript.push(text);
  }
  return transcript.join(" ");
}

export function getSpeechRecognitionErrorMessage(error: string): string {
  switch (error) {
    case "not-allowed":
    case "service-not-allowed":
      return "رفض المتصفح إذن الميكروفون أو خدمة الإملاء.";
    case "no-speech":
      return "ما سمعناش كلامًا؛ حاول مرة أخرى.";
    case "audio-capture":
      return "ما لقيناش ميكروفونًا متاحًا على الجهاز.";
    case "language-not-supported":
      return "المتصفح لا يدعم التعرّف على العربية التونسية؛ جرّب ميكروفون لوحة المفاتيح.";
    case "network":
      return "انقطع اتصال خدمة الإملاء في المتصفح.";
    default:
      return "تعذّر تحويل الصوت إلى نص؛ حاول مرة أخرى أو اكتب المهمة.";
  }
}

export function selectArabicVoice<T extends { lang: string }>(voices: readonly T[]): T | null {
  return (
    voices.find((voice) => voice.lang.replaceAll("_", "-").toLowerCase() === "ar-tn") ??
    voices.find((voice) => voice.lang.replaceAll("_", "-").toLowerCase().startsWith("ar-")) ??
    null
  );
}
