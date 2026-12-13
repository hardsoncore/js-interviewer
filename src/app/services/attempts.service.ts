import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';

import { Attempt } from 'src/app/models/attempt.model';
import { AttemptSources } from 'src/app/enums/statistics.enum';

const STORAGE_KEY = 'attempts';

// localStorage holds only a few megabytes per site, so the log keeps the newest entries
// and drops the oldest ones. Five thousand entries take roughly half a megabyte.
const MAX_STORED_ATTEMPTS = 5000;

// A question can stay on screen while the user is away: the phone is locked or another app is open.
// Without a limit such an attempt would add hours to the statistics, so one attempt never counts for more than this.
export const MAX_COUNTED_ATTEMPT_DURATION_MS = 20 * 60 * 1000;

@Injectable({
  providedIn: 'root'
})
export class AttemptsService {
  private _attempts = new BehaviorSubject<Attempt[]>(this._loadAttempts());

  // Kept only in memory: an attempt that was started before the app was closed is not finished later.
  private attemptStartByQuestionId = new Map<number, number>();

  get attempts$(): Observable<Attempt[]> {
    return this._attempts.asObservable();
  }

  public startAttemptTimer(questionId: number): void {
    const id = Number(questionId);
    const now = Date.now();
    const previousStart = this.attemptStartByQuestionId.get(id);

    // A question that was shown a short time ago continues the same attempt. This happens when
    // the user sees a question in the quiz and then opens its theory. After a long break the attempt starts over.
    const hasRecentStart = previousStart !== undefined && now - previousStart < MAX_COUNTED_ATTEMPT_DURATION_MS;
    if (hasRecentStart) {
      return;
    }

    this.attemptStartByQuestionId.set(id, now);
  }

  public recordAttempt(questionId: number, correctness: number, source: AttemptSources): void {
    const id = Number(questionId);
    const answeredAt = Date.now();

    const attempt: Attempt = {
      questionId: id,
      source,
      correctness,
      answeredAt,
      durationMs: this._measureDuration(id, answeredAt),
    };
    this.attemptStartByQuestionId.delete(id);

    const keptAttempts = [...this._attempts.getValue(), attempt].slice(-MAX_STORED_ATTEMPTS);
    this._saveAttempts(keptAttempts);
  }

  public clearAttempts(): void {
    this.attemptStartByQuestionId.clear();
    this._saveAttempts([]);
  }

  // Returns zero when the question was answered without a recorded start,
  // for example when it was opened before the app was reloaded.
  private _measureDuration(questionId: number, answeredAt: number): number {
    const attemptStart = this.attemptStartByQuestionId.get(questionId);
    if (attemptStart === undefined) {
      return 0;
    }

    return Math.min(answeredAt - attemptStart, MAX_COUNTED_ATTEMPT_DURATION_MS);
  }

  private _loadAttempts(): Attempt[] {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      const parsed = stored ? JSON.parse(stored) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      // corrupted data is replaced by an empty history instead of breaking the app
      return [];
    }
  }

  private _saveAttempts(attempts: Attempt[]): void {
    this._attempts.next(attempts);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(attempts));
  }
}
