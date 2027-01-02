import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VoiceInput, VoiceOutput } from "./VoiceControls";
import {
  extractSpeechTranscript,
  getSpeechRecognitionConstructor,
  getSpeechRecognitionErrorMessage,
  selectArabicVoice,
  type SpeechRecognitionEventLike,
  type SpeechRecognitionLike,
} from "@/lib/voice";

class MockRecognition implements SpeechRecognitionLike {
  static instance: MockRecognition | null = null;
  lang = "";
  interimResults = true;
  continuous = true;
  onresult: SpeechRecognitionLike["onresult"] = null;
  onerror: SpeechRecognitionLike["onerror"] = null;
  onend: SpeechRecognitionLike["onend"] = null;
  start = vi.fn();
  stop = vi.fn();
  abort = vi.fn();

  constructor() {
    MockRecognition.instance = this;
  }
}

afterEach(() => {
  delete (window as Window & { SpeechRecognition?: unknown }).SpeechRecognition;
  delete (window as Window & { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;
  vi.restoreAllMocks();
});

describe("voice controls", () => {
  it("uses the standard or WebKit recognition implementation when available", () => {
    expect(getSpeechRecognitionConstructor({ SpeechRecognition: MockRecognition })).toBe(
      MockRecognition,
    );
    expect(getSpeechRecognitionConstructor({ webkitSpeechRecognition: MockRecognition })).toBe(
      MockRecognition,
    );
    expect(getSpeechRecognitionConstructor({})).toBeNull();
  });

  it("extracts finalized Arabic text and chooses an Arabic device voice", () => {
    const event: SpeechRecognitionEventLike = {
      resultIndex: 1,
      results: [
        [{ transcript: "ignored" }],
        [{ transcript: "مرحبا " }],
        [{ transcript: "يا مساعد" }],
      ],
    };
    expect(extractSpeechTranscript(event)).toBe("مرحبا يا مساعد");
    const tunisianVoice = { lang: "ar-TN" };
    expect(selectArabicVoice([{ lang: "en-US" }, tunisianVoice])).toBe(tunisianVoice);
    expect(selectArabicVoice([{ lang: "en-US" }, { lang: "ar-SA" }])).toEqual({ lang: "ar-SA" });
    expect(selectArabicVoice([{ lang: "en-US" }])).toBeNull();
  });

  it("maps microphone and language errors to actionable Arabic", () => {
    expect(getSpeechRecognitionErrorMessage("not-allowed")).toContain("إذن الميكروفون");
    expect(getSpeechRecognitionErrorMessage("language-not-supported")).toContain(
      "ميكروفون لوحة المفاتيح",
    );
  });

  it("requires explicit browser-audio consent and only returns text for review", () => {
    Object.defineProperty(window, "SpeechRecognition", {
      configurable: true,
      value: MockRecognition,
    });
    const onTranscript = vi.fn();
    render(<VoiceInput onTranscript={onTranscript} />);
    const startButton = screen.getByRole("button", { name: "إملاء صوتي" });
    expect(startButton).toBeDisabled();
    fireEvent.click(startButton);
    expect(MockRecognition.instance).toBeNull();

    fireEvent.click(screen.getByLabelText("أوافق على معالجة المتصفح للصوت عند تشغيل الإملاء."));
    fireEvent.click(startButton);

    const recognition = MockRecognition.instance;
    expect(recognition?.start).toHaveBeenCalledOnce();
    expect(recognition?.lang).toBe("ar-TN");
    recognition?.onresult?.({
      resultIndex: 0,
      results: [[{ transcript: "اكتب تقريرا" }]],
    });
    expect(onTranscript).toHaveBeenCalledWith("اكتب تقريرا");
  });

  it("speaks only after the user activates the device voice button", () => {
    class MockUtterance {
      lang = "";
      voice: { lang: string } | null = null;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(readonly text: string) {}
    }
    const arabicVoice = { lang: "ar-TN" } as SpeechSynthesisVoice;
    const synthesis = {
      cancel: vi.fn(),
      getVoices: vi.fn(() => [arabicVoice]),
      speak: vi.fn(),
    };
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: synthesis,
    });
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      configurable: true,
      value: MockUtterance,
    });

    render(<VoiceOutput text="مرحبا بك" />);
    expect(synthesis.speak).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "اقرأ الإجابة بصوت" }));

    const utterance = synthesis.speak.mock.calls[0]?.[0] as MockUtterance;
    expect(utterance.text).toBe("مرحبا بك");
    expect(utterance.lang).toBe("ar-TN");
    expect(utterance.voice).toBe(arabicVoice);
    expect(synthesis.speak).toHaveBeenCalledOnce();
  });
});
