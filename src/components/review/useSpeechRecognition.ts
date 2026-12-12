import { useEffect, useRef, useState } from 'react';

// lib.dom provides the result types, but not the recognition controller.
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: () => void;
  onresult: (event: { results: SpeechRecognitionResultList }) => void;
  onerror: (event: { error: string }) => void;
  onend: () => void;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

function recognitionError(code: string) {
  switch (code) {
    case 'not-allowed':
      return '请在浏览器设置中允许本站使用麦克风。';
    case 'audio-capture':
      return '无法使用麦克风，请检查设备是否连接或被占用。';
    case 'network':
      return '无法连接语音识别服务，请检查网络后重试。';
    case 'language-not-supported':
    case 'service-not-allowed':
      return '当前浏览器无法使用中文语音识别。';
    case 'timeout':
      return '语音识别服务没有响应，请重试。';
    case 'no-speech':
      return '没听清，请再试一次。';
    default:
      return '语音识别中断，请重试。';
  }
}

type Phase = 'idle' | 'starting' | 'listening' | 'stopping';

export function useSpeechRecognition() {
  const browser = typeof window === 'undefined' ? undefined : (window as SpeechWindow);
  const Recognizer = browser?.SpeechRecognition ?? browser?.webkitSpeechRecognition;
  const unavailable = !browser?.isSecureContext
    ? '请通过 HTTPS 或 localhost 打开页面以使用语音识别。'
    : !Recognizer
      ? '当前浏览器不支持语音识别。'
      : '';

  const session = useRef<{ recognition: Recognition; fail: (code: string) => void } | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [preview, setPreview] = useState('');
  const [error, setError] = useState('');

  // Invalidate first so an abort event or a late result cannot update the form.
  function abort() {
    const current = session.current;
    session.current = null;
    current?.recognition.abort();
  }
  useEffect(() => abort, []);

  // Some engines expose the API but never report a denied permission or a failed connection.
  useEffect(() => {
    const current = session.current;
    if (!current || (phase !== 'starting' && phase !== 'stopping')) return;
    if (phase === 'starting') {
      navigator.permissions?.query({ name: 'microphone' }).then(
        ({ state }) => {
          if (state === 'denied') current.fail('not-allowed');
        },
        () => {}, // Permission queries are optional. The recognition service can still prompt.
      );
    }
    const timeout = window.setTimeout(() => current.fail('timeout'), phase === 'starting' ? 20000 : 8000);
    return () => window.clearTimeout(timeout);
  }, [phase]);

  function cancel() {
    abort();
    setPhase('idle');
    setPreview('');
  }

  function start(onTranscript: (text: string) => void) {
    if (unavailable || !Recognizer || session.current) return;
    setError('');
    setPhase('starting');
    let text = '';
    let confirmed = '';
    try {
      const recognition = new Recognizer();
      function fail(code: string) {
        if (session.current?.recognition !== recognition) return;
        cancel();
        if (confirmed) {
          onTranscript(confirmed);
          setError('识别中断，已填入听清的部分，请核对。');
        } else {
          setError(recognitionError(code));
        }
      }
      session.current = { recognition, fail };
      recognition.lang = 'zh-CN';
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.onstart = () => {
        if (session.current?.recognition === recognition) setPhase('listening');
      };
      recognition.onresult = ({ results }) => {
        if (session.current?.recognition !== recognition) return;
        // Each event contains the entire session, including revised interim text.
        const parts = Array.from(results);
        const transcript = (result: SpeechRecognitionResult) => result[0]?.transcript;
        confirmed = parts
          .filter((part) => part.isFinal)
          .map(transcript)
          .join('')
          .trim();
        text = parts.map(transcript).join('').trim();
        setPreview(text);
      };
      recognition.onerror = ({ error }) => fail(error);
      recognition.onend = () => {
        if (session.current?.recognition !== recognition) return;
        session.current = null;
        setPhase('idle');
        setPreview('');
        if (text) onTranscript(text);
        else setError(recognitionError('no-speech'));
      };
      recognition.start();
    } catch {
      cancel();
      setError('无法开始录音，请检查麦克风权限后重试。');
    }
  }

  function stop() {
    if (!session.current || phase !== 'listening') return;
    // stop() can still produce a final result before the end event.
    setPhase('stopping');
    try {
      session.current.recognition.stop();
    } catch {
      session.current?.fail('aborted');
    }
  }

  return { phase, preview, error: unavailable || error, unavailable, start, stop, cancel };
}
