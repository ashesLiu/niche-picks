'use client';

import { useState } from 'react';
import { getSavedSyncIdentity } from '@/lib/sync/auth';
import { savePersonal } from '@/lib/personal';
import { addReview, db, updateReview } from '@/lib/db';
import type { MergedReview } from '@/lib/types';
import Input from '@/components/ui/Input';
import Textarea from '@/components/ui/Textarea';
import Button from '@/components/ui/Button';
import Toast from '@/components/ui/Toast';
import StarRating from '@/components/ui/StarRating';
import VoiceReviewInput from './VoiceReviewInput';
import { useSpeechRecognition } from './useSpeechRecognition';

const MAX_CONTENT_LENGTH = 2000;

interface ReviewFormProps {
  shopId: string;
  review?: MergedReview;
  onSubmit?: () => void;
  onCancel?: () => void;
}

interface FormErrors {
  rating?: string;
  content?: string;
  general?: string;
}

export default function ReviewForm({ shopId, review, onSubmit, onCancel }: ReviewFormProps) {
  const isEditing = !!review;

  const [fields, setFields] = useState({
    rating: review?.rating ?? 5,
    content: review?.content ?? '',
    avgPrice: review?.avgPrice?.toString() ?? '',
  });
  const { rating, content, avgPrice } = fields;
  const speech = useSpeechRecognition();
  const recording = speech.phase !== 'idle';
  const tooLong = content.length > MAX_CONTENT_LENGTH;
  const [author, setAuthor] = useState(() => review?.author ?? getSavedSyncIdentity().authorName);
  const [visitDate, setVisitDate] = useState(review?.visitDate ?? '');
  const [tagsInput, setTagsInput] = useState(review?.tags?.join(', ') ?? '');
  const [errors, setErrors] = useState<FormErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  function validate(): FormErrors {
    const newErrors: FormErrors = {};
    if (rating < 0 || rating > 5) newErrors.rating = '评分必须在 0-5 之间';
    if (!content.trim()) newErrors.content = '点评内容不能为空';
    return newErrors;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (recording || isSubmitting || tooLong) return;
    setErrors({});

    const validationErrors = validate();
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setIsSubmitting(true);

    try {
      const tags = tagsInput
        .split(/[,，]/)
        .map((t) => t.trim())
        .filter((t) => t.length > 0);
      const reviewData = {
        shopId,
        rating,
        content: content.trim(),
        author: author.trim() || '匿名',
        avgPrice: avgPrice ? Number(avgPrice) : null,
        visitDate: visitDate || null,
        tags: tags.length > 0 ? tags : [],
      };

      await db.transaction('rw', [db.reviewChanges, db.localReviews, db.personal], async () => {
        if (review) {
          await updateReview(review.id, reviewData);
        } else {
          await addReview(reviewData);
          await savePersonal(shopId, { visited: new Date().toISOString() });
        }
      });
      onSubmit?.();
    } catch (err) {
      setErrors({ general: `保存失败: ${err instanceof Error ? err.message : '未知错误'}` });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3 px-4 py-4 sm:space-y-4 sm:px-6 sm:py-5">
      {errors.general && <Toast variant="error">✕ {errors.general}</Toast>}

      <VoiceReviewInput
        speech={speech}
        value={fields}
        disabled={isSubmitting}
        onChange={(next) => {
          setFields(next);
          setErrors({});
        }}
      />

      <fieldset className="min-w-0 space-y-3 sm:space-y-4" disabled={recording}>
        <div>
          <label className="block text-sm font-medium text-foreground mb-1">
            评分 <span className="text-red-500">*</span>
          </label>
          <div className="flex items-center gap-2">
            <StarRating rating={rating} size="md" onChange={(rating) => setFields({ ...fields, rating })} />
            <span className="text-lg font-semibold text-foreground tabular-nums">{rating.toFixed(1)}</span>
          </div>
          <input
            type="range"
            aria-label="评分"
            min="0"
            max="5"
            step="0.1"
            value={rating}
            onChange={(e) => setFields({ ...fields, rating: Number(e.target.value) })}
            className="w-full mt-2"
          />
          {errors.rating && <p className="mt-1 text-xs text-red-600">{errors.rating}</p>}
        </div>

        <Textarea
          id="review-content"
          label="点评内容 *"
          value={content}
          onChange={(e) => setFields({ ...fields, content: e.target.value })}
          placeholder="分享你的体验..."
          rows={4}
          maxLength={MAX_CONTENT_LENGTH}
          error={
            tooLong
              ? `点评最多 ${MAX_CONTENT_LENGTH} 字，请删减 ${content.length - MAX_CONTENT_LENGTH} 字`
              : errors.content
          }
        />

        <Input
          id="review-author"
          maxLength={40}
          label="作者"
          value={author}
          onChange={(e) => setAuthor(e.target.value)}
          placeholder="你的名字"
        />

        <div className="grid grid-cols-2 gap-3">
          <Input
            id="review-price"
            label="人均消费 (¥)"
            type="number"
            min={0}
            max={1000000}
            step="any"
            value={avgPrice}
            onChange={(e) => setFields({ ...fields, avgPrice: e.target.value })}
            placeholder="如：80"
          />
          <Input
            id="review-date"
            label="到访日期"
            type="date"
            value={visitDate}
            onChange={(e) => setVisitDate(e.target.value)}
          />
        </div>

        <Input
          id="review-tags"
          label="标签"
          value={tagsInput}
          onChange={(e) => setTagsInput(e.target.value)}
          placeholder="用逗号分隔，如：环境好, 值得推荐"
        />
      </fieldset>

      <p className="text-xs text-muted">
        点评会先保存为本机草稿，可在同步管理中提交。
        {!review && '提交后自动标记为去过。'}
      </p>
      <div className="flex gap-3 pt-1">
        <Button type="submit" disabled={isSubmitting || recording || tooLong} className="flex-1">
          {isSubmitting ? '保存中...' : isEditing ? '更新点评' : '提交点评'}
        </Button>
        {onCancel && (
          <Button type="button" variant="secondary" onClick={onCancel}>
            取消
          </Button>
        )}
      </div>
    </form>
  );
}
