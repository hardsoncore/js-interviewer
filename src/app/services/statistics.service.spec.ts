import { TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';

import { DAILY_ACTIVITY_DAYS, StatisticsService } from './statistics.service';
import { QuestionsService } from './questions.service';
import { ResultsService } from './results.service';
import { AttemptsService } from './attempts.service';
import { StreakService } from './streak.service';
import { Question, Results } from 'src/app/models/question.model';
import { Attempt } from 'src/app/models/attempt.model';
import { UserStatistics } from 'src/app/models/statistics.model';
import { QuestionCategories, QuestionLevels } from 'src/app/enums/questions.enum';
import { AttemptSources, DayPeriods } from 'src/app/enums/statistics.enum';

function makeQuestion(id: number, level: QuestionLevels, category: string): Question {
  return {
    id,
    name: `Question ${id}`,
    answer: `answers/${id}.md`,
    level,
    tags: [],
    category: category as QuestionCategories,
    structure: [],
  };
}

function makeAttempt(questionId: number, source: AttemptSources, correctness: number, answeredAt: Date, durationMs: number): Attempt {
  return { questionId, source, correctness, answeredAt: answeredAt.getTime(), durationMs };
}

describe('StatisticsService', () => {
  // "Now" is fixed to 11 December 2026, 12:00 local time, so day-based numbers are stable.
  const now = new Date(2026, 11, 11, 12, 0);

  let questions$: BehaviorSubject<Question[]>;
  let results$: BehaviorSubject<Results[]>;
  let attempts$: BehaviorSubject<Attempt[]>;
  let streak$: BehaviorSubject<number>;
  let service: StatisticsService;

  function readStatistics(): UserStatistics {
    let statistics: UserStatistics;
    service.getStatistics().subscribe(current => statistics = current).unsubscribe();
    return statistics;
  }

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(now);

    questions$ = new BehaviorSubject<Question[]>([
      makeQuestion(1, QuestionLevels.junior, 'JavaScript'),
      makeQuestion(2, QuestionLevels.middle, 'JavaScript'),
      makeQuestion(3, QuestionLevels.middle, 'Angular'),
      makeQuestion(4, QuestionLevels.senior, ''),
    ]);
    results$ = new BehaviorSubject<Results[]>([
      { id: 1, correctness: 100 },
      { id: 2, correctness: 40 },
      { id: 3, correctness: 0 },
      { id: 4, correctness: 80 },
    ]);
    // The log is chronological, the newest attempt is the last one.
    attempts$ = new BehaviorSubject<Attempt[]>([
      makeAttempt(99, AttemptSources.theory, 100, new Date(2026, 10, 1, 15, 0), 50_000),
      makeAttempt(1, AttemptSources.quiz, 100, new Date(2026, 11, 9, 9, 0), 60_000),
      makeAttempt(2, AttemptSources.quiz, 40, new Date(2026, 11, 10, 20, 0), 120_000),
      makeAttempt(2, AttemptSources.quiz, 20, new Date(2026, 11, 11, 2, 0), 30_000),
      makeAttempt(4, AttemptSources.quiz, 80, new Date(2026, 11, 11, 10, 0), 0),
    ]);
    streak$ = new BehaviorSubject<number>(2);

    TestBed.configureTestingModule({
      providers: [
        { provide: QuestionsService, useValue: { questions: questions$ } },
        { provide: ResultsService, useValue: { results: results$ } },
        { provide: AttemptsService, useValue: { attempts$ } },
        { provide: StreakService, useValue: { streak$ } },
      ],
    });
    service = TestBed.inject(StatisticsService);
  });

  afterEach(() => jasmine.clock().uninstall());

  it('should summarize the overall progress over all questions', () => {
    expect(readStatistics().overall).toEqual({
      questionsCount: 4,
      masteredCount: 1,
      inProgressCount: 2,
      notStartedCount: 1,
      averageCorrectness: 55,
    });
  });

  it('should group progress by level in the Junior, Middle, Senior order', () => {
    const levelGroups = readStatistics().levelGroups;

    expect(levelGroups.map(group => group.name)).toEqual([QuestionLevels.junior, QuestionLevels.middle, QuestionLevels.senior]);
    expect(levelGroups[1]).toEqual(jasmine.objectContaining({ questionsCount: 2, inProgressCount: 1, averageCorrectness: 20 }));
  });

  it('should group progress by category, the largest category first and questions without a category under an empty name', () => {
    const categoryGroups = readStatistics().categoryGroups;

    expect(categoryGroups.map(group => group.name)).toEqual(['JavaScript', 'Angular', '']);
    expect(categoryGroups[0]).toEqual(jasmine.objectContaining({ questionsCount: 2, masteredCount: 1, averageCorrectness: 70 }));
  });

  it('should count attempts and their sources', () => {
    const statistics = readStatistics();

    expect(statistics.attemptsCount).toBe(5);
    expect(statistics.quizAttemptsCount).toBe(4);
    expect(statistics.theoryAttemptsCount).toBe(1);
    expect(statistics.averageQuizCorrectness).toBe(60);
  });

  it('should sum the study time and average only attempts with a measured duration', () => {
    const statistics = readStatistics();

    expect(statistics.studyTimeMs).toBe(260_000);
    expect(statistics.averageAttemptDurationMs).toBe(65_000);
  });

  it('should count active days and find the longest run of consecutive days', () => {
    const statistics = readStatistics();

    expect(statistics.activeDaysCount).toBe(4);
    expect(statistics.currentStreak).toBe(2);
    expect(statistics.bestStreak).toBe(3);
  });

  it('should use the current streak as the best one when the log has no longer run', () => {
    streak$.next(10);

    expect(readStatistics().bestStreak).toBe(10);
  });

  it('should build daily activity for the last days with today last', () => {
    const dailyActivity = readStatistics().dailyActivity;
    const today = dailyActivity[dailyActivity.length - 1];
    const yesterday = dailyActivity[dailyActivity.length - 2];

    expect(dailyActivity.length).toBe(DAILY_ACTIVITY_DAYS);
    expect(today.dayStart).toEqual(new Date(2026, 11, 11));
    expect(today).toEqual(jasmine.objectContaining({ attemptsCount: 2, studyTimeMs: 30_000 }));
    expect(yesterday).toEqual(jasmine.objectContaining({ attemptsCount: 1, studyTimeMs: 120_000 }));
  });

  it('should count attempts by the time of day', () => {
    expect(readStatistics().dayPeriodActivity).toEqual([
      { period: DayPeriods.morning, attemptsCount: 2 },
      { period: DayPeriods.afternoon, attemptsCount: 1 },
      { period: DayPeriods.evening, attemptsCount: 1 },
      { period: DayPeriods.night, attemptsCount: 1 },
    ]);
  });

  it('should list started but not mastered questions, the lowest result first', () => {
    const weakestQuestions = readStatistics().weakestQuestions;

    expect(weakestQuestions.map(activity => activity.question.id)).toEqual([2, 4]);
    expect(weakestQuestions[0]).toEqual(jasmine.objectContaining({ correctness: 40, attemptsCount: 2, studyTimeMs: 150_000 }));
  });

  it('should list questions by the time spent on them, without questions that took no time', () => {
    const longestStudiedQuestions = readStatistics().longestStudiedQuestions;

    expect(longestStudiedQuestions.map(activity => activity.question.id)).toEqual([2, 1]);
  });

  it('should list recent attempts newest first and skip questions missing from the catalog', () => {
    const recentAttempts = readStatistics().recentAttempts;

    expect(recentAttempts.map(answered => answered.question.id)).toEqual([4, 2, 2, 1]);
  });

  it('should return zeros when there is no history', () => {
    attempts$.next([]);
    const statistics = readStatistics();

    expect(statistics.attemptsCount).toBe(0);
    expect(statistics.studyTimeMs).toBe(0);
    expect(statistics.averageAttemptDurationMs).toBe(0);
    expect(statistics.averageQuizCorrectness).toBe(0);
    expect(statistics.activeDaysCount).toBe(0);
    expect(statistics.bestStreak).toBe(2);
    expect(statistics.recentAttempts).toEqual([]);
  });
});
