import { TestBed } from '@angular/core/testing';

import { AttemptsService, MAX_COUNTED_ATTEMPT_DURATION_MS } from './attempts.service';
import { Attempt } from 'src/app/models/attempt.model';
import { AttemptSources } from 'src/app/enums/statistics.enum';

describe('AttemptsService', () => {
  const startTime = new Date(2026, 11, 11, 10, 0, 0);
  let service: AttemptsService;

  function readAttempts(): Attempt[] {
    let attempts: Attempt[] = [];
    service.attempts$.subscribe(current => attempts = current).unsubscribe();
    return attempts;
  }

  function advanceClock(durationMs: number): void {
    jasmine.clock().tick(durationMs);
  }

  beforeEach(() => {
    localStorage.clear();
    jasmine.clock().install();
    jasmine.clock().mockDate(startTime);

    TestBed.configureTestingModule({});
    service = TestBed.inject(AttemptsService);
  });

  afterEach(() => {
    jasmine.clock().uninstall();
    localStorage.clear();
  });

  it('should start with an empty history when storage is empty', () => {
    expect(readAttempts()).toEqual([]);
  });

  it('should start with an empty history when stored data is corrupted', () => {
    localStorage.setItem('attempts', '{not json');
    const freshService = new AttemptsService();

    let attempts: Attempt[] = [];
    freshService.attempts$.subscribe(current => attempts = current).unsubscribe();

    expect(attempts).toEqual([]);
  });

  it('should measure the time from the start of the attempt to the answer', () => {
    service.startAttemptTimer(5);
    advanceClock(90_000);

    service.recordAttempt(5, 80, AttemptSources.quiz);

    expect(readAttempts()).toEqual([{
      questionId: 5,
      source: AttemptSources.quiz,
      correctness: 80,
      answeredAt: startTime.getTime() + 90_000,
      durationMs: 90_000,
    }]);
  });

  it('should persist recorded attempts to localStorage', () => {
    service.recordAttempt(5, 100, AttemptSources.theory);

    const stored = JSON.parse(localStorage.getItem('attempts') ?? '[]');
    expect(stored.length).toBe(1);
    expect(stored[0].questionId).toBe(5);
  });

  it('should record zero duration when the question has no started timer', () => {
    service.recordAttempt(5, 100, AttemptSources.theory);

    expect(readAttempts()[0].durationMs).toBe(0);
  });

  it('should limit one attempt to the maximum counted duration', () => {
    service.startAttemptTimer(5);
    advanceClock(MAX_COUNTED_ATTEMPT_DURATION_MS * 3);

    service.recordAttempt(5, 50, AttemptSources.quiz);

    expect(readAttempts()[0].durationMs).toBe(MAX_COUNTED_ATTEMPT_DURATION_MS);
  });

  it('should continue the attempt when the same question is opened again shortly after', () => {
    service.startAttemptTimer(5);
    advanceClock(60_000);
    service.startAttemptTimer(5);
    advanceClock(30_000);

    service.recordAttempt(5, 100, AttemptSources.theory);

    expect(readAttempts()[0].durationMs).toBe(90_000);
  });

  it('should restart the attempt when the same question is opened again after a long break', () => {
    service.startAttemptTimer(5);
    advanceClock(MAX_COUNTED_ATTEMPT_DURATION_MS + 1);
    service.startAttemptTimer(5);
    advanceClock(10_000);

    service.recordAttempt(5, 100, AttemptSources.theory);

    expect(readAttempts()[0].durationMs).toBe(10_000);
  });

  it('should keep separate timers for different questions', () => {
    service.startAttemptTimer(1);
    advanceClock(10_000);
    service.startAttemptTimer(2);
    advanceClock(5_000);

    service.recordAttempt(1, 100, AttemptSources.quiz);

    expect(readAttempts()[0].durationMs).toBe(15_000);
  });

  it('should start a new attempt after the previous one was recorded', () => {
    service.startAttemptTimer(5);
    advanceClock(10_000);
    service.recordAttempt(5, 50, AttemptSources.quiz);

    advanceClock(60_000);
    service.recordAttempt(5, 70, AttemptSources.quiz);

    expect(readAttempts()[1].durationMs).toBe(0);
  });

  it('should clear the history and the running timers', () => {
    service.startAttemptTimer(5);
    service.recordAttempt(5, 100, AttemptSources.quiz);
    service.startAttemptTimer(6);

    service.clearAttempts();
    advanceClock(10_000);
    service.recordAttempt(6, 100, AttemptSources.quiz);

    expect(readAttempts().length).toBe(1);
    expect(readAttempts()[0].durationMs).toBe(0);
  });
});
