import { useState } from 'react';
import { LoaderCircle, Mic, MicOff, Square, Undo2 } from 'lucide-react';
import Button from '@/components/ui/Button';
import { parseVoiceReview } from '@/lib/voice-review';
import type { useSpeechRecognition } from './useSpeechRecognition';

interface Fields {
  content: string;
  rating: number;
  avgPrice: string;
}

interface Props {
  speech: ReturnType<typeof useSpeechRecognition>;
  value: Fields;
  onChange: (fields: Fields) => void;
  disabled: boolean;
}

export default function VoiceReviewInput({ speech, value, onChange, disabled }: Props) {
  const [last, setLast] = useState<{ before: Fields; after: Fields; message: string }>();
  const { phase, preview, error, unavailable, start, stop, cancel } = speech;

  function apply(result: ReturnType<typeof parseVoiceReview>, source: 'speech' | 'keyboard') {
    const after = {
      content:
        source === 'speech' ? [value.content, result.content].filter(Boolean).join('\n') : result.content,
      rating: result.rating ?? value.rating,
      avgPrice: result.avgPrice?.toString() ?? value.avgPrice,
    };
    const message = [
      result.rating != null ? result.rating + ' 分' : '未识别到评分',
      result.avgPrice != null && '人均 ¥' + result.avgPrice,
      !after.content.trim() && '请补充点评内容',
    ]
      .filter(Boolean)
      .join(' · ');
    setLast({ before: value, after, message });
    onChange(after);
  }

  if (phase !== 'idle') {
    const listening = phase === 'listening';
    return (
      <div className="rounded-xl bg-primary-muted p-3">
        <div className="flex items-center gap-2">
          <Button onClick={stop} disabled={!listening} className="px-3 py-2">
            {listening ? (
              <Square size={14} fill="currentColor" />
            ) : (
              <LoaderCircle className="motion-safe:animate-spin" size={16} />
            )}
            {listening ? '停止录音' : phase === 'starting' ? '正在启动' : '正在识别'}
          </Button>
          {listening && (
            <span className="inline-flex items-center gap-1.5 text-xs text-primary-hover">
              <span className="size-2 rounded-full bg-primary motion-safe:animate-pulse" />
              录音中
            </span>
          )}
          <Button variant="ghost" className="ml-auto px-1 py-2" onClick={cancel}>
            取消录音
          </Button>
        </div>
        <p
          role="status"
          className="mt-2 flex max-h-24 flex-col-reverse overflow-auto break-words text-sm leading-6"
        >
          <span className="shrink-0">
            {preview ||
              (phase === 'starting'
                ? '请允许浏览器使用麦克风'
                : listening
                  ? '说说你打几分，体验如何…'
                  : '正在整理点评…')}
          </span>
        </p>
      </div>
    );
  }

  // A keyboard's dictation feature can still provide the same text when Web Speech is unavailable.
  const typed = error ? parseVoiceReview(value.content) : undefined;
  const canExtract = typed && (typed.rating != null || typed.avgPrice != null);
  // Once a field is edited, undoing the whole dictation would discard that edit.
  const canUndo = last?.after === value;
  return (
    <div className="rounded-xl bg-background px-3 py-2.5">
      <div className="flex items-center gap-3">
        {unavailable ? (
          <MicOff size={18} className="text-muted" />
        ) : (
          <Button
            variant="secondary"
            className="shrink-0 px-3 py-2 text-primary-hover"
            disabled={disabled}
            onClick={() => start((text) => apply(parseVoiceReview(text), 'speech'))}
          >
            <Mic size={16} />
            开始录音
          </Button>
        )}
        <div className="text-xs leading-5" role="status">
          {error ? (
            <>
              <p>{error}</p>
              <p className="text-muted">也可用键盘听写，再提取评分。</p>
            </>
          ) : (
            <>
              <p>“四星半，人均八十，汤很鲜”</p>
              <p className="text-muted">浏览器可能在云端识别语音</p>
            </>
          )}
        </div>
      </div>
      {canExtract && (
        <Button
          variant="ghost"
          size="sm"
          disabled={disabled}
          className="mt-1 text-primary-hover"
          onClick={() => apply(typed, 'keyboard')}
        >
          从点评内容提取评分和人均
        </Button>
      )}
      {canUndo && (
        <div className="mt-1 flex items-center gap-1 text-xs text-success" role="status">
          <span>{last.message}</span>
          <Button
            variant="ghost"
            size="sm"
            className="ml-auto shrink-0 gap-1"
            disabled={disabled}
            onClick={() => {
              onChange(last.before);
              setLast(undefined);
            }}
          >
            <Undo2 size={14} />
            撤销
          </Button>
        </div>
      )}
    </div>
  );
}
